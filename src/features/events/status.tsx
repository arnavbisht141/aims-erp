import { CalendarClock, CircleCheck, Radio } from "lucide-react";
import type { StatusDef } from "@/components/ui/status";
import { formatDate, formatShortDate, formatTime, formatWeekday, istDateString } from "@/lib/dates";
import type { EventStatus } from "./schema";

/** Status = icon + text + colour (docs/08 §9). */
export const EVENT_STATUS_DEFS: Record<EventStatus, StatusDef> = {
  planning: { label: "Planning", tone: "info", icon: CalendarClock },
  live: { label: "Live", tone: "success", icon: Radio },
  done: { label: "Done", tone: "neutral", icon: CircleCheck },
};

/** "14 Feb 2027" or "14 Feb – 16 Feb 2027". Event dates are IST calendar dates. */
export function eventDateRange(startsOn: string, endsOn: string): string {
  if (startsOn === endsOn) return formatDate(startsOn);
  return `${formatShortDate(startsOn)} – ${formatDate(endsOn)}`;
}

/** "Sun 14 Feb, 10:00 am – 1:00 pm" (or both ends in full when a slot crosses midnight). */
export function slotTimeRange(startsAt: Date, endsAt: Date): string {
  if (istDateString(startsAt) === istDateString(endsAt))
    return `${formatWeekday(startsAt)}, ${formatTime(startsAt)} – ${formatTime(endsAt)}`;
  return `${formatWeekday(startsAt)}, ${formatTime(startsAt)} – ${formatWeekday(endsAt)}, ${formatTime(endsAt)}`;
}

/** A compact date tile for list rows: day number over the month. */
export function DateTile({ date, muted }: { date: string; muted?: boolean }) {
  const [day, month] = formatShortDate(date).split(" ");
  return (
    <span
      className={
        muted
          ? "flex size-12 flex-col items-center justify-center rounded-xl bg-surface-sunken text-fg-muted"
          : "flex size-12 flex-col items-center justify-center rounded-xl bg-accent-soft text-accent-ink"
      }
      aria-hidden
    >
      <span className="tabular font-display text-lg leading-none font-semibold">{day}</span>
      <span className="text-xs leading-tight">{month}</span>
    </span>
  );
}
