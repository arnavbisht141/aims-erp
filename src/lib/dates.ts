import { TZDate } from "@date-fns/tz";

/** Everything is displayed in IST with a fixed locale, so server and client render identically. */
export const TIME_ZONE = "Asia/Kolkata";
export const LOCALE = "en-GB";

const fmt = (opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(LOCALE, { timeZone: TIME_ZONE, ...opts });
const dateFmt = fmt({ day: "numeric", month: "short", year: "numeric" });
const shortDateFmt = fmt({ day: "numeric", month: "short" });
const weekdayFmt = fmt({ weekday: "short", day: "numeric", month: "short" });
const timeFmt = fmt({ hour: "numeric", minute: "2-digit", hour12: true });
const dateTimeFmt = fmt({
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

type DateInput = Date | string | number;
const toDate = (d: DateInput) => (d instanceof Date ? d : new Date(d));

export const formatDate = (d: DateInput) => dateFmt.format(toDate(d));
export const formatShortDate = (d: DateInput) => shortDateFmt.format(toDate(d));
export const formatWeekday = (d: DateInput) => weekdayFmt.format(toDate(d));
export const formatTime = (d: DateInput) => timeFmt.format(toDate(d)).replace(" ", "\u00a0");
export const formatDateTime = (d: DateInput) => dateTimeFmt.format(toDate(d));

/** Calendar parts of an instant, in IST. */
export function istParts(d: DateInput) {
  const z = new TZDate(toDate(d).getTime(), TIME_ZONE);
  return {
    year: z.getFullYear(),
    month: z.getMonth() + 1,
    day: z.getDate(),
    hour: z.getHours(),
    minute: z.getMinutes(),
  };
}

/** YYYY-MM-DD for an instant, in IST (used for `date` columns and digest keys). */
export function istDateString(d: DateInput): string {
  const p = istParts(d);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** Midnight IST at the start of the given IST calendar date, as a UTC instant. */
export function istMidnight(year: number, month: number, day: number): Date {
  return new Date(new TZDate(year, month - 1, day, 0, 0, 0, TIME_ZONE).getTime());
}

/** Parse a `datetime-local` value ("2027-02-14T18:30") as IST wall-clock time. */
export function parseIstLocal(value: string): Date {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) throw new Error(`Invalid local date-time: ${value}`);
  const [, y, mo, d, h, mi] = m.map(Number) as [number, number, number, number, number, number];
  return new Date(new TZDate(y, mo - 1, d, h, mi, 0, TIME_ZONE).getTime());
}

/** Format an instant as a `datetime-local` value in IST. */
export function toIstLocalInput(d: DateInput): string {
  const p = istParts(d);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

const DAY = 86_400_000;

/** "in 3 days", "tomorrow", "today", "2 days ago": calendar days in IST. */
export function relativeDays(target: DateInput, now: DateInput): string {
  const a = istParts(target);
  const b = istParts(now);
  const diff = Math.round(
    (Date.UTC(a.year, a.month - 1, a.day) - Date.UTC(b.year, b.month - 1, b.day)) / DAY,
  );
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  if (diff === -1) return "yesterday";
  return diff > 0 ? `in ${diff} days` : `${-diff} days ago`;
}

/** "just now", "5m ago", "3h ago", "2d ago", then a date. */
export function timeAgo(d: DateInput, now: DateInput): string {
  const ms = toDate(now).getTime() - toDate(d).getTime();
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.floor(h / 24);
  if (days < 7) return `${days}d ago`;
  return formatShortDate(d);
}

export function daysBetween(a: DateInput, b: DateInput): number {
  return (toDate(b).getTime() - toDate(a).getTime()) / DAY;
}
