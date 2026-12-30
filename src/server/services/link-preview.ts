import "server-only";
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import type { Readable } from "node:stream";

/**
 * Server-side link previews (docs/modules/04 and 05: "prefill the title from the page title",
 * "fetch the title on submit, server-side with a timeout").
 *
 * Fetching a URL a member typed is a classic SSRF hole: the server could be pointed at
 * localhost, the cloud metadata endpoint or another internal service. So:
 *  - only http(s) on the default ports, no credentials in the URL;
 *  - every resolved address is checked *at connect time* (a custom DNS lookup on the socket), so a
 *    hostname can't pass a check and then rebind to 127.0.0.1;
 *  - redirects are followed manually (max 3) and each hop is re-checked;
 *  - a hard overall timeout and a response size cap, HTML only.
 * We use node:http(s) instead of fetch() because fetch has no supported hook for the socket's
 * DNS lookup without installing undici.
 */

export type LinkPreview = { title: string | null; siteName: string | null; finalUrl: string };

const DEFAULT_TIMEOUT_MS = 3000;
const DEFAULT_MAX_BYTES = 256 * 1024;
const MAX_REDIRECTS = 3;
const USER_AGENT = "Mozilla/5.0 (compatible; LinkPreview/1.0)";

/* ---------------- Address and URL guards ---------------- */

const BLOCKED = new net.BlockList();
for (const [range, prefix] of [
  ["0.0.0.0", 8], // "this" network
  ["10.0.0.0", 8], // private
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local, incl. cloud metadata 169.254.169.254
  ["172.16.0.0", 12], // private
  ["192.0.0.0", 24], // IETF protocol assignments
  ["192.0.2.0", 24], // TEST-NET-1
  ["192.88.99.0", 24], // 6to4 relay anycast
  ["192.168.0.0", 16], // private
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // TEST-NET-2
  ["203.0.113.0", 24], // TEST-NET-3
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved + broadcast
] as const) {
  BLOCKED.addSubnet(range, prefix, "ipv4");
}
for (const [range, prefix] of [
  ["::", 128], // unspecified
  ["::1", 128], // loopback
  ["64:ff9b::", 96], // NAT64 (can embed any IPv4)
  ["64:ff9b:1::", 48], // local-use NAT64
  ["100::", 64], // discard
  ["2001::", 32], // Teredo (embeds IPv4)
  ["2001:db8::", 32], // documentation
  ["2002::", 16], // 6to4 (embeds IPv4)
  ["fc00::", 7], // unique local
  ["fe80::", 10], // link-local
  ["fec0::", 10], // old site-local
  ["ff00::", 8], // multicast
] as const) {
  BLOCKED.addSubnet(range, prefix, "ipv6");
}

/** True for loopback, private, link-local, reserved and other non-public addresses (v4 and v6). */
export function isPrivateAddress(ip: string): boolean {
  const bare = ip.replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  const version = net.isIP(bare);
  if (version === 0) return true; // not an IP at all: refuse rather than guess
  // IPv4-mapped IPv6 (::ffff:a.b.c.d) is matched against the IPv4 rules by BlockList.
  return BLOCKED.check(bare, version === 4 ? "ipv4" : "ipv6");
}

const BLOCKED_HOST_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".lan",
  ".home.arpa",
  ".intranet",
  ".corp",
];

/**
 * The shape checks we can do before touching the network. Returns the parsed URL, or null when
 * it must not be fetched. The WHATWG parser already turns tricks like http://2130706433/ or
 * http://0x7f.1/ into 127.0.0.1, so the literal-IP check below sees the real address.
 */
export function checkFetchableUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (url.port && url.port !== "80" && url.port !== "443") return null;
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host) return null;
  if (host === "localhost" || BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s))) return null;
  const literal = host.replace(/^\[|\]$/g, "");
  if (net.isIP(literal)) return isPrivateAddress(literal) ? null : url;
  if (!host.includes(".")) return null; // single-label names resolve inside networks
  return url;
}

type LookupImpl = (
  hostname: string,
  options: dns.LookupAllOptions,
  callback: (err: NodeJS.ErrnoException | null, addresses: dns.LookupAddress[]) => void,
) => void;

const systemLookup: LookupImpl = (hostname, options, callback) => dns.lookup(hostname, options, callback);

/**
 * A socket `lookup` that refuses to connect if ANY resolved address is non-public. Because the
 * socket uses exactly the addresses this returns, DNS rebinding between "check" and "connect"
 * isn't possible. The resolver is injectable for tests.
 */
export function createSafeLookup(resolve: LookupImpl = systemLookup): net.LookupFunction {
  return (hostname, options, callback) => {
    resolve(hostname, { ...options, all: true }, (err, addresses) => {
      if (err) return callback(err, "", 4);
      const list = Array.isArray(addresses) ? addresses : [];
      if (list.length === 0 || list.some((a) => isPrivateAddress(a.address))) {
        const blocked: NodeJS.ErrnoException = new Error(
          `Refusing to connect to a non-public address for ${hostname}`,
        );
        blocked.code = "EBLOCKED";
        return callback(blocked, "", 4);
      }
      if (options.all) return callback(null, list);
      const first = list[0]!;
      return callback(null, first.address, first.family);
    });
  };
}

const safeLookup = createSafeLookup();

/* ---------------- HTML reading and parsing ---------------- */

/**
 * Read at most `maxBytes` from the body, stopping early once `</head>` has arrived (titles and
 * meta tags live there). Always destroys the stream when done so the socket is released.
 */
export async function readHtmlHead(stream: Readable, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of stream) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
      const room = maxBytes - size;
      chunks.push(room < buf.length ? buf.subarray(0, room) : buf);
      size += Math.min(buf.length, room);
      if (size >= maxBytes) break;
      if (/<\/head\s*>/i.test(buf.toString("latin1"))) break;
    }
  } finally {
    stream.destroy();
  }
  return Buffer.concat(chunks);
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  middot: "·",
  bull: "•",
  copy: "©",
  reg: "®",
  trade: "™",
  laquo: "«",
  raquo: "»",
};

export function decodeEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body: string) => {
    if (body[0] === "#") {
      const code =
        body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return match;
      try {
        return String.fromCodePoint(code);
      } catch {
        return match;
      }
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match;
  });
}

function clean(value: string | undefined | null, max = 200): string | null {
  if (!value) return null;
  const text = decodeEntities(value)
    .replace(/\p{Cc}/gu, " ") // control characters from untrusted page text
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

const ATTR_RE = /([a-zA-Z_:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;

function metaTags(html: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const attrs: Record<string, string> = {};
    for (const m of tag.matchAll(ATTR_RE)) {
      const key = m[1]!.toLowerCase();
      attrs[key] = m[2] ?? m[3] ?? m[4] ?? "";
    }
    const key = (attrs.property ?? attrs.name ?? "").toLowerCase();
    if (key && attrs.content !== undefined && !out.has(key)) out.set(key, attrs.content);
  }
  return out;
}

/** Page title (og:title, then twitter:title, then <title>) and site name from an HTML head. */
export function parseHtmlMeta(html: string): { title: string | null; siteName: string | null } {
  const meta = metaTags(html);
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1];
  return {
    title: clean(meta.get("og:title")) ?? clean(meta.get("twitter:title")) ?? clean(titleTag),
    siteName: clean(meta.get("og:site_name"), 80) ?? clean(meta.get("application-name"), 80),
  };
}

function charsetFrom(contentType: string | undefined, head: Buffer): string {
  const fromHeader = contentType?.match(/charset=["']?([\w-]+)/i)?.[1];
  if (fromHeader) return fromHeader;
  const fromMeta = head
    .toString("latin1", 0, Math.min(head.length, 2048))
    .match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1];
  return fromMeta ?? "utf-8";
}

function decode(body: Buffer, charset: string): string {
  try {
    return new TextDecoder(charset, { fatal: false }).decode(body);
  } catch {
    return new TextDecoder("utf-8", { fatal: false }).decode(body);
  }
}

/* ---------------- Fetching ---------------- */

type Hop = { kind: "redirect"; location: string } | { kind: "html"; html: string } | { kind: "skip" };

function requestOnce(url: URL, deadline: number, maxBytes: number): Promise<Hop> {
  return new Promise((resolve, reject) => {
    const remaining = deadline - Date.now();
    if (remaining <= 0) return reject(new Error("timeout"));
    const mod = url.protocol === "https:" ? https : http;
    const req = mod.request(
      url,
      {
        method: "GET",
        lookup: safeLookup,
        signal: AbortSignal.timeout(remaining),
        headers: {
          "user-agent": USER_AGENT,
          accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
          "accept-language": "en",
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          res.destroy();
          return resolve({ kind: "redirect", location: res.headers.location });
        }
        const type = String(res.headers["content-type"] ?? "");
        if (status < 200 || status >= 300 || !/text\/html|application\/xhtml\+xml/i.test(type)) {
          res.destroy();
          return resolve({ kind: "skip" });
        }
        readHtmlHead(res, maxBytes)
          .then((body) => resolve({ kind: "html", html: decode(body, charsetFrom(type, body)) }))
          .catch(reject);
      },
    );
    req.on("error", reject);
    req.end();
  });
}

const cache = new Map<string, { at: number; value: LinkPreview | null }>();
const CACHE_TTL_MS = 10 * 60_000;
const CACHE_MISS_TTL_MS = 60_000;
const CACHE_MAX = 200;

/**
 * Fetch a page's title and site name. Never throws: any failure (blocked, slow, not HTML) gives
 * null, and the caller carries on without a preview. Results are cached in memory for 10 minutes
 * so "check the link" and "submit" don't fetch twice on the same instance.
 */
export async function fetchLinkPreview(
  raw: string,
  opts: { timeoutMs?: number; maxBytes?: number } = {},
): Promise<LinkPreview | null> {
  const first = checkFetchableUrl(raw);
  if (!first) return null;
  const key = first.toString();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < (hit.value ? CACHE_TTL_MS : CACHE_MISS_TTL_MS)) return hit.value;

  const deadline = Date.now() + (opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  let value: LinkPreview | null = null;
  try {
    let url: URL | null = first;
    for (let hop = 0; url && hop <= MAX_REDIRECTS; hop++) {
      const res: Hop = await requestOnce(url, deadline, maxBytes);
      if (res.kind === "redirect") {
        let next: URL | null = null;
        try {
          next = checkFetchableUrl(new URL(res.location, url).toString());
        } catch {
          next = null;
        }
        url = next;
        continue;
      }
      if (res.kind === "html") {
        const meta = parseHtmlMeta(res.html);
        value = { ...meta, finalUrl: url.toString() };
      }
      break;
    }
  } catch {
    value = null;
  }
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: Date.now(), value });
  return value;
}
