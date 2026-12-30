import type { Tier } from "@/lib/tiers";
import { istParts } from "@/lib/dates";

export type Rollover = { month: number; day: number };
export const DEFAULT_ROLLOVER: Rollover = { month: 8, day: 1 };

/**
 * E = the calendar year in which the *current* academic year ends, computed in Asia/Kolkata.
 * On 2026-12-28 the academic year is Aug 2026–Jul 2027, so E = 2027. (docs/03-rbac.md §2.1)
 */
export function academicYearEnd(now: Date, rollover: Rollover = DEFAULT_ROLLOVER): number {
  const { year, month, day } = istParts(now);
  const pastRollover = month > rollover.month || (month === rollover.month && day >= rollover.day);
  return pastRollover ? year + 1 : year;
}

/** 1–4 while studying (≤0 = not started yet, treated as 1st year), null once graduated. */
export function yearOfStudy(
  gradYear: number,
  now: Date,
  rollover: Rollover = DEFAULT_ROLLOVER,
): number | null {
  const E = academicYearEnd(now, rollover);
  if (gradYear < E) return null;
  return Math.max(1, 4 - (gradYear - E));
}

/** Tier from grad year alone [D-010]. Rolls over automatically because it is computed from `now`. */
export function deriveTier(gradYear: number, now: Date, rollover: Rollover = DEFAULT_ROLLOVER): Tier {
  const E = academicYearEnd(now, rollover);
  if (gradYear < E) return "honorable"; // alumni
  const year = 4 - (gradYear - E);
  if (year >= 4) return "honorable";
  if (year === 3) return "council";
  if (year === 2) return "core";
  return "member"; // year 1, or not started yet
}

export function isGraduated(gradYear: number, now: Date, rollover: Rollover = DEFAULT_ROLLOVER): boolean {
  return gradYear < academicYearEnd(now, rollover);
}

export type TierInputs = {
  gradYear: number;
  tierOverride: Tier | null;
  tierOverrideUntil: Date | null;
};

/** tier = active override ?? derived from grad year. */
export function resolveTier(m: TierInputs, now: Date, rollover: Rollover = DEFAULT_ROLLOVER): Tier {
  if (m.tierOverride && (!m.tierOverrideUntil || m.tierOverrideUntil.getTime() > now.getTime())) {
    return m.tierOverride;
  }
  return deriveTier(m.gradYear, now, rollover);
}

/** The next rollover instant after `now` (default expiry for specific-role grants [Open B4]). */
export function nextRolloverDate(now: Date, rollover: Rollover = DEFAULT_ROLLOVER): Date {
  const E = academicYearEnd(now, rollover);
  // The current academic year ends at midnight IST on the rollover date in year E.
  return new Date(Date.UTC(E, rollover.month - 1, rollover.day) - 5.5 * 3_600_000);
}
