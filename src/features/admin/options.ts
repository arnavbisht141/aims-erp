import { formatDate, istDateString } from "@/lib/dates";
import { yearLabel } from "@/lib/tiers";
import type { MemberOption } from "./member-picker";

/** Shape people.listMemberOptions rows for the MemberPicker ("2nd year", "Alumni"). */
export function toMemberOptions(
  rows: { id: string; name: string; avatarUrl: string | null; yearOfStudy: number | null }[],
): MemberOption[] {
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    avatarUrl: r.avatarUrl,
    detail: yearLabel(r.yearOfStudy),
  }));
}

/**
 * Grants and overrides end at an exclusive instant (midnight IST after the last day, or midnight at
 * the rollover). People think in last days, so "until 31 Jul 2027" means "through 31 July".
 */
export function lastDay(end: Date | string): Date {
  return new Date(new Date(end).getTime() - 1);
}

export const formatUntil = (end: Date | string) => formatDate(lastDay(end));

/** The `<input type="date">` value for an exclusive end instant. */
export const untilInputValue = (end: Date | string) => istDateString(lastDay(end));
