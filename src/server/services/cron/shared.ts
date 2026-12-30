import "server-only";
import { istParts } from "@/lib/dates";
import type { Queryable } from "@/server/db";
import { sentReminders } from "@/server/db/schema";

export const DAY_MS = 86_400_000;

/** What a cron job reports back. `failed` lists sub-steps that broke; the job still did the rest. */
export type JobCounts = Record<string, number | string | boolean> & { failed?: string };

/** Whole calendar days from `now` to `target`, in IST (0 = today, 1 = tomorrow). */
export function calendarDaysUntil(target: Date, now: Date): number {
  const a = istParts(target);
  const b = istParts(now);
  return Math.round((Date.UTC(a.year, a.month - 1, a.day) - Date.UTC(b.year, b.month - 1, b.day)) / DAY_MS);
}

/**
 * Record that `key` was sent to these members and return only those who hadn't had it yet.
 * The primary key (member_id, key) makes the reminder idempotent even if the cron runs twice.
 */
export async function claimReminders(
  q: Queryable,
  memberIds: readonly string[],
  key: string,
  now: Date,
): Promise<string[]> {
  const ids = [...new Set(memberIds)];
  if (ids.length === 0) return [];
  const rows = await q
    .insert(sentReminders)
    .values(ids.map((memberId) => ({ memberId, key, sentAt: now })))
    .onConflictDoNothing()
    .returning({ memberId: sentReminders.memberId });
  return rows.map((r) => r.memberId);
}
