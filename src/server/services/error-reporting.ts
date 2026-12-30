import "server-only";

/**
 * Server error reporting to Sentry, switched on by SENTRY_DSN (docs/07 §2). This posts one event to
 * Sentry's documented envelope endpoint instead of pulling in the full @sentry/nextjs SDK: the app only
 * needs "tell me when the server throws", and a 60-line reporter is easier to hand over each year.
 * If browser-side error capture is ever needed, replace this with @sentry/nextjs.
 *
 * Privacy (docs/04 §9): never send headers, cookies, request bodies, emails or names. Only the error,
 * the route and an opaque member ID when known.
 */

type ParsedDsn = { endpoint: string; publicKey: string; dsn: string };
let cached: ParsedDsn | null | undefined;

function parseDsn(): ParsedDsn | null {
  if (cached !== undefined) return cached;
  const dsn = process.env.SENTRY_DSN;
  cached = null;
  if (!dsn) return cached;
  try {
    const u = new URL(dsn);
    const projectId = u.pathname.replace(/^\//, "");
    if (!u.username || !projectId) return cached;
    cached = { endpoint: `${u.protocol}//${u.host}/api/${projectId}/envelope/`, publicKey: u.username, dsn };
  } catch {
    cached = null;
  }
  return cached;
}

export type ErrorContext = {
  scope: string;
  path?: string;
  method?: string;
  routeType?: string;
  memberId?: string;
  extra?: Record<string, unknown>;
};

function eventId(): string {
  return crypto.randomUUID().replace(/-/g, "");
}

export async function reportError(err: unknown, context: ErrorContext): Promise<void> {
  if (process.env.NODE_ENV === "test") return;
  const target = parseDsn();
  if (!target) return;

  const error = err instanceof Error ? err : new Error(String(err));
  const digest =
    typeof err === "object" && err !== null && "digest" in err
      ? String((err as { digest: unknown }).digest)
      : undefined;
  const id = eventId();
  const event = {
    event_id: id,
    timestamp: Date.now() / 1000,
    platform: "node",
    level: "error",
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
    release: process.env.VERCEL_GIT_COMMIT_SHA,
    transaction: context.path?.split("?")[0],
    exception: { values: [{ type: error.name, value: error.message }] },
    tags: { scope: context.scope, routeType: context.routeType, method: context.method, digest },
    user: context.memberId ? { id: context.memberId } : undefined,
    extra: { stack: error.stack, ...context.extra },
  };
  const body = [
    JSON.stringify({ event_id: id, sent_at: new Date().toISOString(), dsn: target.dsn }),
    JSON.stringify({ type: "event" }),
    JSON.stringify(event),
  ].join("\n");

  try {
    await fetch(target.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-sentry-envelope",
        "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${target.publicKey}, sentry_client=aims-workspace/1.0`,
      },
      body,
      signal: AbortSignal.timeout(2500),
    });
  } catch {
    // Reporting must never break the request that failed.
  }
}
