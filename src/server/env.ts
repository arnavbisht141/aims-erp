import "server-only";

/** Read a required server env var, failing loudly with a helpful message. */
export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return v;
}

export const isProduction = () => process.env.NODE_ENV === "production";

/**
 * Dev persona login is impossible in production: it needs a non-production NODE_ENV *and* an explicit
 * flag (docs/04 §8). tests/integration/dev-login.test.ts asserts the route 404s under production config.
 */
export const isDevLoginEnabled = () =>
  process.env.NODE_ENV !== "production" && process.env.ENABLE_DEV_LOGIN === "true";

export const appUrl = () => process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
