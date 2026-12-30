import { reportError } from "./error-reporting";

/**
 * Error logging. Details go to the server log (Vercel keeps them) and to Sentry when SENTRY_DSN is set,
 * never to the user (docs/04 §9).
 */
export function logError(scope: string, err: unknown, extra?: Record<string, unknown>): void {
  if (process.env.NODE_ENV === "test" && !process.env.DEBUG_TEST_ERRORS) return;
  console.error(`[${scope}]`, err, extra ?? "");
  void reportError(err, { scope, extra });
}

export function logInfo(scope: string, message: string, extra?: Record<string, unknown>): void {
  if (process.env.NODE_ENV === "test") return;
  console.info(`[${scope}] ${message}`, extra ?? "");
}
