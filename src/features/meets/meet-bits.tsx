import { Ban, Users } from "lucide-react";
import Link from "next/link";
import { Chip } from "@/components/ui/chip";
import { StatusBadge } from "@/components/ui/status";
import { formatTime, istParts } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { MeetListItem } from "@/server/data/meets";
import type { AttendanceFlag } from "@/server/services/attendance/stats";
import { FLAG_SHORT, FLAG_STATUS, MODE_LABELS } from "./labels";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Day + month tile: the quickest way to scan a list of meets. Always IST. */
export function DateBlock({ date, muted, className }: { date: Date; muted?: boolean; className?: string }) {
  const p = istParts(date);
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-12 shrink-0 flex-col items-center justify-center rounded-lg border border-border bg-surface leading-none",
        muted && "opacity-60",
        className,
      )}
    >
      <span className="tabular font-display text-lg font-semibold">{p.day}</span>
      <span className="mt-0.5 text-xs text-fg-subtle">{MONTHS[p.month - 1]}</span>
    </span>
  );
}

export function FlagBadge({
  flag,
  short,
  className,
}: {
  flag: AttendanceFlag;
  short?: boolean;
  className?: string;
}) {
  const def = FLAG_STATUS[flag];
  return <StatusBadge status={short ? { ...def, label: FLAG_SHORT[flag] } : def} className={className} />;
}

export function meetMeta(
  m: Pick<MeetListItem, "typeLabel" | "startsAt" | "endsAt" | "mode" | "location">,
): string {
  const place = m.mode === "offline" ? (m.location ?? MODE_LABELS.offline) : MODE_LABELS[m.mode];
  return [m.typeLabel, `${formatTime(m.startsAt)}–${formatTime(m.endsAt)}`, place].join(" · ");
}

/** A compact, whole-row tap target: date, title, meta, and your own status (or the headcount). */
export function MeetRow({ meet }: { meet: MeetListItem }) {
  const cancelled = meet.status === "cancelled";
  return (
    <Link
      href={`/meets/${meet.id}`}
      className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-sunken"
    >
      <DateBlock date={meet.startsAt} muted={cancelled} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          className={cn("truncate text-sm font-medium text-fg", cancelled && "text-fg-subtle line-through")}
        >
          {meet.title}
        </span>
        <span className="truncate text-sm text-fg-subtle">{meetMeta(meet)}</span>
      </span>
      <span className="shrink-0">
        {cancelled ? (
          <Chip tone="outline" icon={<Ban aria-hidden />}>
            Cancelled
          </Chip>
        ) : meet.myFlag ? (
          <FlagBadge flag={meet.myFlag} short />
        ) : meet.headcount !== null ? (
          <Chip tone="neutral" icon={<Users aria-hidden />} className="tabular">
            {meet.headcount}
          </Chip>
        ) : null}
      </span>
    </Link>
  );
}
