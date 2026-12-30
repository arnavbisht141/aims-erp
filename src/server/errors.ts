/**
 * Known errors map to friendly messages in the UI. Anything else is logged and shown as a generic
 * "That didn't go through" (docs/08 §3): raw errors never reach the client.
 */
export type ErrorCode =
  "forbidden" | "not_found" | "conflict" | "validation" | "unauthenticated" | "internal";

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "That's not something you can do (yet).") {
    super("forbidden", message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "We couldn't find that. It may have been removed.") {
    super("not_found", message);
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super("conflict", message);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, fieldErrors?: Record<string, string[]>) {
    super("validation", message, fieldErrors);
  }
}

export class UnauthenticatedError extends AppError {
  constructor() {
    super("unauthenticated", "Your session ended. Sign in again.");
  }
}

/** Postgres unique violation, e.g. a second vote on the same poll. */
export function isUniqueViolation(err: unknown, constraint?: string): boolean {
  const e = findPgError(err);
  return !!e && e.code === "23505" && (!constraint || e.constraint === constraint);
}

function findPgError(err: unknown): { code?: string; constraint?: string } | undefined {
  let cur: unknown = err;
  for (let i = 0; i < 4 && cur && typeof cur === "object"; i++) {
    const c = cur as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (typeof c.code === "string" && /^\d{5}$/.test(c.code)) {
      return { code: c.code, constraint: typeof c.constraint === "string" ? c.constraint : undefined };
    }
    cur = c.cause;
  }
  return undefined;
}
