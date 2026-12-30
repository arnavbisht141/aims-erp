import "server-only";
import { logError } from "@/server/services/log";
import { reconcileBadges } from "./badges";
import { sendDailyDigests } from "./digest";
import {
  closeExpiredCollabPosts,
  flipGraduatedToAlumni,
  pruneOldRows,
  remindExpiringRoles,
  rolloverHeadsUp,
} from "./housekeeping";
import { sendOpportunityReminders } from "./reminders";
import type { JobCounts } from "./shared";

export type JobResult = JobCounts & { ok: boolean; error?: string };
export type CronReport = { ok: boolean; ranAt: string; durationMs: number; jobs: Record<string, JobResult> };

/**
 * The one daily job (docs/07: no queues, no Redis; Vercel Cron calls /api/cron/daily). Jobs run in
 * order and in isolation: one failing is logged and reported, and the rest still run. The digest
 * goes last so today's reminders and housekeeping notices make it into today's email.
 */
const JOBS: [name: string, run: (now: Date) => Promise<JobCounts>][] = [
  ["opportunityReminders", sendOpportunityReminders],
  ["collabExpiry", closeExpiredCollabPosts],
  ["alumni", flipGraduatedToAlumni],
  ["roleExpiry", remindExpiringRoles],
  ["rolloverHeadsUp", rolloverHeadsUp],
  ["badges", reconcileBadges],
  ["prune", pruneOldRows],
  ["digest", sendDailyDigests],
];

export async function runDailyCron(now: Date = new Date()): Promise<CronReport> {
  const started = Date.now();
  const jobs: Record<string, JobResult> = {};
  for (const [name, run] of JOBS) {
    try {
      const counts = await run(now);
      jobs[name] = counts.failed
        ? { ...counts, ok: false, error: `Some steps failed: ${counts.failed}` }
        : { ...counts, ok: true };
    } catch (err) {
      logError(`cron.${name}`, err);
      // Details stay in the server log; the response only says which job broke.
      jobs[name] = { ok: false, error: "Failed. See the server logs." };
    }
  }
  return {
    ok: Object.values(jobs).every((j) => j.ok),
    ranAt: now.toISOString(),
    durationMs: Date.now() - started,
    jobs,
  };
}
