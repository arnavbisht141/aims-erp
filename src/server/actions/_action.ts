import "server-only";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Viewer } from "@/server/authz/access";
import { requireActionViewer } from "@/server/authz/viewer";
import { db, type Tx } from "@/server/db";
import { AppError, isUniqueViolation, type ErrorCode } from "@/server/errors";
import { track } from "@/server/services/analytics";
import { logError } from "@/server/services/log";

export type ActionError = { code: ErrorCode; message: string; fieldErrors?: Record<string, string[]> };
export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: ActionError };

export type ActionContext = {
  viewer: Viewer;
  tx: Tx;
  now: Date;
  /** Run after the transaction commits (emails, revalidation-heavy work). Errors are logged, not thrown. */
  afterCommit: (fn: () => Promise<void> | void) => void;
};

type Options = {
  revalidate?: string[];
  /** Product-analytics event sent after success, keyed by member ID only (src/server/services/analytics.ts). */
  event?: string;
};

const ACTION_BRAND = Symbol.for("aims.action");

export const GENERIC_ERROR = "That didn't go through. Try again in a sec.";

/**
 * Every mutation goes through here (CLAUDE.md #3, docs/07 §4):
 * Zod parse → requireViewer() → handler in a DB transaction → known errors mapped to friendly results
 * → unknown errors logged with a generic message → revalidate → after-commit work.
 * The actor always comes from the session; the client never sends tier, role or actor ids (03 §7.7).
 */
export function action<S extends z.ZodType, T>(
  schema: S,
  handler: (input: z.output<S>, ctx: ActionContext) => Promise<T>,
  options: Options = {},
): ((input: z.input<S>) => Promise<ActionResult<T>>) & { [ACTION_BRAND]: true } {
  const run = async (raw: z.input<S>): Promise<ActionResult<T>> => {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      const flat = z.flattenError(parsed.error);
      const fieldErrors: Record<string, string[]> = {};
      for (const [k, v] of Object.entries(flat.fieldErrors))
        if (Array.isArray(v) && v.length) fieldErrors[k] = v as string[];
      return {
        ok: false,
        error: {
          code: "validation",
          message: flat.formErrors[0] ?? "Check the highlighted fields.",
          fieldErrors,
        },
      };
    }
    const deferred: (() => Promise<void> | void)[] = [];
    try {
      const viewer = await requireActionViewer();
      const now = new Date();
      const data = await db.transaction((tx) =>
        handler(parsed.data, { viewer, tx, now, afterCommit: (fn) => void deferred.push(fn) }),
      );
      revalidatePath("/", "layout");
      for (const p of options.revalidate ?? []) revalidatePath(p);
      for (const fn of deferred) {
        try {
          await fn();
        } catch (err) {
          logError("action.afterCommit", err);
        }
      }
      if (options.event) void track(viewer.memberId, options.event);
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: toActionError(err) };
    }
  };
  return Object.assign(run, { [ACTION_BRAND]: true as const });
}

export function toActionError(err: unknown): ActionError {
  if (err instanceof AppError) return { code: err.code, message: err.message, fieldErrors: err.fieldErrors };
  if (isUniqueViolation(err)) return { code: "conflict", message: "That already exists." };
  logError("action", err);
  return { code: "internal", message: GENERIC_ERROR };
}

export function isAction(fn: unknown): boolean {
  return typeof fn === "function" && (fn as unknown as Record<symbol, unknown>)[ACTION_BRAND] === true;
}

/**
 * For the few mutations a signed-out visitor may make (requesting access). Same validation,
 * transaction and error mapping, but no viewer. Keep these rare and rate-limited by constraints.
 */
export function publicAction<S extends z.ZodType, T>(
  schema: S,
  handler: (
    input: z.output<S>,
    ctx: { tx: Tx; now: Date; afterCommit: ActionContext["afterCommit"] },
  ) => Promise<T>,
): ((input: z.input<S>) => Promise<ActionResult<T>>) & { [ACTION_BRAND]: true } {
  const run = async (raw: z.input<S>): Promise<ActionResult<T>> => {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      const flat = z.flattenError(parsed.error);
      const fieldErrors: Record<string, string[]> = {};
      for (const [k, v] of Object.entries(flat.fieldErrors))
        if (Array.isArray(v) && v.length) fieldErrors[k] = v as string[];
      return {
        ok: false,
        error: { code: "validation", message: "Check the highlighted fields.", fieldErrors },
      };
    }
    const deferred: (() => Promise<void> | void)[] = [];
    try {
      const data = await db.transaction((tx) =>
        handler(parsed.data, { tx, now: new Date(), afterCommit: (fn) => void deferred.push(fn) }),
      );
      for (const fn of deferred) {
        try {
          await fn();
        } catch (err) {
          logError("publicAction.afterCommit", err);
        }
      }
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: toActionError(err) };
    }
  };
  return Object.assign(run, { [ACTION_BRAND]: true as const });
}
