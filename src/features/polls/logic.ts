import type { ResultsVisibility } from "./schema";

/**
 * Pure poll rules, shared by the DAL and unit tests (docs/modules/07, docs/03 §5.5).
 * A poll past `closesAt` counts as closed, computed on read, so no cron is needed.
 */
export function isPollClosed(p: { status: "open" | "closed"; closesAt: Date | null }, now: Date): boolean {
  return p.status === "closed" || (p.closesAt !== null && p.closesAt.getTime() <= now.getTime());
}

export type ResultsAccess = {
  closed: boolean;
  visibility: ResultsVisibility;
  hasVoted: boolean;
  isCreator: boolean;
  /** `poll.view_live_results` or `poll.manage_any`. */
  liveAccess: boolean;
};

/** May this viewer receive counts? If not, the server never sends them. */
export function canSeeResults(a: ResultsAccess): boolean {
  if (a.closed || a.isCreator || a.liveAccess) return true;
  if (a.visibility === "always") return true;
  if (a.visibility === "after_vote") return a.hasVoted;
  return false;
}

/** Why counts are hidden, for the copy under the options. */
export function hiddenResultsReason(a: ResultsAccess): "vote_first" | "after_close" | null {
  if (canSeeResults(a)) return null;
  return a.visibility === "after_vote" ? "vote_first" : "after_close";
}

export type OptionResult = { id: string; count: number; percent: number };

/** percent = round(count / total × 100); "leading" = every option tied at the max, when max > 0. */
export function pollResults(
  options: readonly { id: string }[],
  counts: ReadonlyMap<string, number>,
): { total: number; options: OptionResult[]; leadingIds: string[] } {
  const rows = options.map((o) => ({ id: o.id, count: counts.get(o.id) ?? 0 }));
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  const withPct = rows.map((r) => ({ ...r, percent: total === 0 ? 0 : Math.round((r.count / total) * 100) }));
  const top = Math.max(0, ...rows.map((r) => r.count));
  return {
    total,
    options: withPct,
    leadingIds: top === 0 ? [] : rows.filter((r) => r.count === top).map((r) => r.id),
  };
}
