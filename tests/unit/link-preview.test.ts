import { Readable } from "node:stream";
import type dns from "node:dns";
import { describe, expect, it } from "vitest";
import {
  checkFetchableUrl,
  createSafeLookup,
  decodeEntities,
  fetchLinkPreview,
  isPrivateAddress,
  parseHtmlMeta,
  readHtmlHead,
} from "@/server/services/link-preview";

describe("isPrivateAddress (SSRF guard)", () => {
  it.each([
    "127.0.0.1",
    "127.255.0.9",
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.10",
    "169.254.169.254", // cloud metadata
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "255.255.255.255",
    "::1",
    "::",
    "fe80::1",
    "FE80::abcd",
    "fc00::1",
    "fd12:3456::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::ffff:10.0.0.1",
    "64:ff9b::a00:1",
    "2002:7f00:1::",
    "[::1]",
    "not-an-ip",
  ])("blocks %s", (ip) => {
    expect(isPrivateAddress(ip)).toBe(true);
  });

  it.each([
    "8.8.8.8",
    "1.1.1.1",
    "93.184.216.34",
    "172.32.0.1",
    "2606:4700:4700::1111",
    "2001:4860:4860::8888",
  ])("allows %s", (ip) => {
    expect(isPrivateAddress(ip)).toBe(false);
  });
});

describe("checkFetchableUrl", () => {
  it.each([
    "http://localhost/",
    "http://LOCALHOST:80/admin",
    "http://foo.localhost/",
    "http://printer.local/",
    "http://metadata.google.internal/",
    "http://127.0.0.1/",
    "http://2130706433/", // decimal 127.0.0.1
    "http://0x7f.1/", // hex shorthand
    "http://[::1]/",
    "http://169.254.169.254/latest/meta-data/",
    "http://10.0.0.5/",
    "https://example.com:8443/", // non-default port
    "http://example.com:22/",
    "ftp://example.com/file",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "https://user:pass@example.com/",
    "http://intranet/",
    "not a url",
  ])("refuses %s", (url) => {
    expect(checkFetchableUrl(url)).toBeNull();
  });

  it.each([
    "https://example.com/",
    "http://example.com:80/page",
    "https://arxiv.org:443/abs/1706.03762",
    "https://8.8.8.8/",
  ])("accepts %s", (url) => {
    expect(checkFetchableUrl(url)).not.toBeNull();
  });
});

describe("createSafeLookup (checks addresses at connect time, so DNS rebinding can't sneak through)", () => {
  type Resolver = (
    h: string,
    o: dns.LookupAllOptions,
    cb: (e: NodeJS.ErrnoException | null, a: dns.LookupAddress[]) => void,
  ) => void;
  const resolveTo =
    (...addresses: string[]): Resolver =>
    (_h, _o, cb) =>
      cb(
        null,
        addresses.map((address) => ({ address, family: address.includes(":") ? 6 : 4 })),
      );

  function run(resolver: Resolver, all: boolean) {
    const lookup = createSafeLookup(resolver);
    return new Promise<{ err: NodeJS.ErrnoException | null; address: unknown; family?: number }>((resolve) =>
      lookup("evil.example", { all }, (err, address, family) => resolve({ err, address, family })),
    );
  }

  it("refuses a hostname that resolves to a private address", async () => {
    const res = await run(resolveTo("10.0.0.7"), false);
    expect(res.err?.code).toBe("EBLOCKED");
  });

  it("refuses when any one of several addresses is private", async () => {
    const res = await run(resolveTo("93.184.216.34", "127.0.0.1"), true);
    expect(res.err?.code).toBe("EBLOCKED");
  });

  it("passes public addresses through in both callback shapes", async () => {
    const single = await run(resolveTo("93.184.216.34"), false);
    expect(single).toMatchObject({ err: null, address: "93.184.216.34", family: 4 });
    const many = await run(resolveTo("93.184.216.34", "2606:2800:220:1::1"), true);
    expect(many.err).toBeNull();
    expect(Array.isArray(many.address) && many.address).toHaveLength(2);
  });

  it("passes resolver errors through", async () => {
    const failing: Resolver = (_h, _o, cb) => {
      const e: NodeJS.ErrnoException = new Error("nope");
      e.code = "ENOTFOUND";
      cb(e, []);
    };
    expect((await run(failing, false)).err?.code).toBe("ENOTFOUND");
  });
});

describe("parseHtmlMeta", () => {
  it("prefers og:title and reads the site name, whatever the attribute order", () => {
    const html = `<html><head>
      <title>Attention Is All You Need | arXiv</title>
      <meta content="Attention Is All You Need" property="og:title">
      <meta property='og:site_name' content='arXiv.org'>
    </head>`;
    expect(parseHtmlMeta(html)).toEqual({ title: "Attention Is All You Need", siteName: "arXiv.org" });
  });

  it("falls back to <title>, decodes entities and collapses whitespace", () => {
    const html = "<head><title>\n  Tips &amp; tricks &#8212; PyTorch&#x2019;s   guide </title></head>";
    expect(parseHtmlMeta(html)).toEqual({ title: "Tips & tricks — PyTorch’s guide", siteName: null });
  });

  it("caps very long titles and returns nulls for an empty page", () => {
    const long = parseHtmlMeta(`<title>${"a".repeat(500)}</title>`).title!;
    expect(long.length).toBeLessThanOrEqual(200);
    expect(long.endsWith("…")).toBe(true);
    expect(parseHtmlMeta("<p>no head</p>")).toEqual({ title: null, siteName: null });
  });

  it("leaves unknown entities alone and strips control characters", () => {
    expect(decodeEntities("a &bogus; b &#0; c")).toBe("a &bogus; b &#0; c");
    expect(parseHtmlMeta("<title>one\u0007two</title>").title).toBe("one two");
  });
});

describe("readHtmlHead", () => {
  it("stops at the size cap", async () => {
    const stream = Readable.from([
      Buffer.alloc(40_000, "a"),
      Buffer.alloc(40_000, "b"),
      Buffer.alloc(40_000, "c"),
    ]);
    const body = await readHtmlHead(stream, 50_000);
    expect(body.length).toBe(50_000);
    expect(stream.destroyed).toBe(true);
  });

  it("stops early once </head> arrives", async () => {
    let pulled = 0;
    const chunks = ["<html><head><title>x</title>", "</head><body>", "lots of body", "more body"];
    const stream = new Readable({
      read() {
        const next = chunks[pulled++];
        this.push(next === undefined ? null : Buffer.from(next));
      },
    });
    const body = await readHtmlHead(stream, 1_000_000);
    expect(body.toString()).toContain("</head>");
    expect(body.toString()).not.toContain("more body");
  });
});

describe("fetchLinkPreview", () => {
  it("never touches blocked targets and returns null instead of throwing", async () => {
    for (const url of [
      "http://127.0.0.1/",
      "http://localhost/",
      "http://169.254.169.254/",
      "http://[::1]/",
      "ftp://example.com/",
    ]) {
      await expect(fetchLinkPreview(url, { timeoutMs: 200 })).resolves.toBeNull();
    }
  });
});
