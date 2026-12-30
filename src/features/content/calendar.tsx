import { ChevronLeft, ChevronRight, Lightbulb } from "lucide-react";
import Link from "next/link";
import { StatusBadge } from "@/components/ui/status";
import { formatTime, formatWeekday, istDateString } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { ContentCard } from "@/server/data/content";
import { CONTENT_PLATFORM_LABELS } from "./schema";
import { CONTENT_STATUS_DEFS } from "./status";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const monthTitle = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const pad = (n: number) => String(n).padStart(2, "0");

/** "2027-01" for the month before/after. */
export function shiftMonth(year: number, month: number, by: number): string {
  const d = new Date(Date.UTC(year, month - 1 + by, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

/**
 * Month view, Monday first. On phones the grid shows a dot per item and the list underneath does the
 * talking; from 640px the titles sit in the cells. Everything is in IST calendar days.
 */
export function ContentCalendar({
  year,
  month,
  items,
  unscheduled,
  today,
  hrefFor,
}: {
  year: number;
  month: number;
  items: ContentCard[];
  unscheduled: ContentCard[];
  /** IST "YYYY-MM-DD". */
  today: string;
  /** Builds the calendar URL for another month ("YYYY-MM"). */
  hrefFor: (month: string) => string;
}) {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7; // Monday = 0
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: days }, (_, i) => i + 1),
  ];
  while (cells.length % 7) cells.push(null);

  const byDay = new Map<string, ContentCard[]>();
  for (const it of items) {
    if (!it.plannedFor) continue;
    const key = istDateString(it.plannedFor);
    byDay.set(key, [...(byDay.get(key) ?? []), it]);
  }
  const keyFor = (day: number) => `${year}-${pad(month)}-${pad(day)}`;
  const thisMonth = today.slice(0, 7) === `${year}-${pad(month)}`;
  const agendaDays = [...byDay.keys()].sort();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-lg font-semibold">{monthTitle.format(first)}</h2>
        <div className="flex items-center gap-1">
          {!thisMonth ? (
            <Link
              href={hrefFor(today.slice(0, 7))}
              className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-fg-muted hover:bg-surface-sunken hover:text-fg"
            >
              This month
            </Link>
          ) : null}
          <Link
            href={hrefFor(shiftMonth(year, month, -1))}
            aria-label="Previous month"
            className="inline-flex size-11 items-center justify-center rounded-lg text-fg-muted hover:bg-surface-sunken hover:text-fg"
          >
            <ChevronLeft className="size-5" aria-hidden />
          </Link>
          <Link
            href={hrefFor(shiftMonth(year, month, 1))}
            aria-label="Next month"
            className="inline-flex size-11 items-center justify-center rounded-lg text-fg-muted hover:bg-surface-sunken hover:text-fg"
          >
            <ChevronRight className="size-5" aria-hidden />
          </Link>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-surface">
        <div className="grid grid-cols-7 border-b border-border bg-surface-sunken text-center text-xs font-medium text-fg-subtle">
          {WEEKDAYS.map((w) => (
            <div key={w} className="py-2">
              <span className="sm:hidden" aria-hidden>
                {w[0]}
              </span>
              <span className="max-sm:sr-only">{w}</span>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((day, i) => {
            if (day === null)
              return (
                <div
                  key={`blank-${i}`}
                  className="min-h-14 border-r border-b border-border bg-surface-sunken/40 sm:min-h-28 [&:nth-child(7n)]:border-r-0"
                />
              );
            const key = keyFor(day);
            const list = byDay.get(key) ?? [];
            const isToday = key === today;
            return (
              <div
                key={key}
                className="relative min-h-14 border-r border-b border-border p-1 sm:min-h-28 sm:p-1.5 [&:nth-child(7n)]:border-r-0"
              >
                <span
                  className={cn(
                    "tabular inline-flex size-7 items-center justify-center rounded-full text-xs",
                    isToday ? "bg-accent font-semibold text-accent-fg" : "text-fg-muted",
                  )}
                >
                  {day}
                </span>
                {list.length ? (
                  <>
                    {/* Phones: dots that jump to the day in the list below. */}
                    <a
                      href={`#day-${key}`}
                      className="absolute inset-0 sm:hidden"
                      aria-label={`${formatWeekday(key)}: ${list.length} planned`}
                    >
                      <span className="absolute inset-x-1 bottom-1.5 flex justify-center gap-0.5" aria-hidden>
                        {list.slice(0, 3).map((c) => (
                          <span
                            key={c.id}
                            className={cn(
                              "size-1.5 rounded-full",
                              c.status === "posted" ? "bg-success" : "bg-accent",
                            )}
                          />
                        ))}
                      </span>
                    </a>
                    <ul className="mt-1 hidden flex-col gap-1 sm:flex">
                      {list.slice(0, 3).map((c) => {
                        const Icon = CONTENT_STATUS_DEFS[c.status].icon;
                        return (
                          <li key={c.id}>
                            <Link
                              href={`/content/${c.id}`}
                              title={`${c.title} · ${CONTENT_STATUS_DEFS[c.status].label}`}
                              className={cn(
                                "flex items-center gap-1 rounded-md px-1.5 py-1 text-xs hover:bg-surface-sunken",
                                c.status === "posted" ? "text-fg-subtle" : "text-fg",
                              )}
                            >
                              <Icon className="size-3 shrink-0 text-fg-subtle" aria-hidden />
                              <span className="truncate">{c.title}</span>
                            </Link>
                          </li>
                        );
                      })}
                      {list.length > 3 ? (
                        <li>
                          <a href={`#day-${key}`} className="px-1.5 text-xs text-fg-subtle hover:underline">
                            +{list.length - 3} more
                          </a>
                        </li>
                      ) : null}
                    </ul>
                  </>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      <section aria-labelledby="agenda-heading">
        <h2 id="agenda-heading" className="mb-3 text-base font-semibold">
          This month
        </h2>
        {agendaDays.length === 0 ? (
          <p className="text-sm text-fg-subtle">Nothing planned this month yet.</p>
        ) : (
          <ol className="flex flex-col gap-4">
            {agendaDays.map((key) => (
              <li key={key} id={`day-${key}`} className="scroll-mt-20">
                <p
                  className={cn(
                    "mb-2 text-sm font-medium",
                    key === today ? "text-accent-ink" : "text-fg-muted",
                  )}
                >
                  {formatWeekday(key)}
                  {key === today ? " · today" : ""}
                </p>
                <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
                  {(byDay.get(key) ?? []).map((c) => (
                    <ItemRow key={c.id} c={c} />
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </section>

      {unscheduled.length ? (
        <section aria-labelledby="unscheduled-heading">
          <h2 id="unscheduled-heading" className="mb-1 flex items-center gap-2 text-base font-semibold">
            <Lightbulb className="size-4 text-fg-subtle" aria-hidden /> No date yet
            <span className="tabular font-normal text-fg-subtle">{unscheduled.length}</span>
          </h2>
          <p className="mb-3 text-sm text-fg-subtle">Ideas and drafts waiting for a slot on the calendar.</p>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
            {unscheduled.map((c) => (
              <ItemRow key={c.id} c={c} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function ItemRow({ c }: { c: ContentCard }) {
  return (
    <li>
      <Link
        href={`/content/${c.id}`}
        className="flex min-h-14 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-surface-sunken"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-sm font-medium text-fg">{c.title}</span>
          <span className="truncate text-xs text-fg-subtle">
            {CONTENT_PLATFORM_LABELS[c.platform]}
            {c.plannedFor ? ` · ${formatTime(c.plannedFor)}` : ""}
            {c.owner ? ` · ${c.owner.name}` : ""}
          </span>
        </span>
        <StatusBadge status={CONTENT_STATUS_DEFS[c.status]} />
      </Link>
    </li>
  );
}
