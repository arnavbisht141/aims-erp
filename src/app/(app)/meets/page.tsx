import { CalendarDays, ChartNoAxesColumn, Inbox, Plus, UserCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FilterChip, FilterRow, withParam } from "@/components/shared/filter-link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ListGroup } from "@/components/ui/list-row";
import { PageHeader } from "@/components/ui/page-header";
import { ListSkeleton } from "@/components/ui/skeleton";
import { LinkTabs } from "@/components/ui/tabs";
import { MeetRow } from "@/features/meets/meet-bits";
import { istParts } from "@/lib/dates";
import { oneOf, str, type SP } from "@/lib/search-params";
import { can, requireViewer } from "@/server/authz/viewer";
import { getAttendanceAdminQueue, listMeets, type MeetListItem } from "@/server/data/meets";
import { getSettings } from "@/server/data/settings";

export const metadata: Metadata = { title: "Meets" };

export default function MeetsPage(props: PageProps<"/meets">) {
  return (
    <>
      <PageHeader
        title="Meets"
        description="GBMs, workshops and everything in between. Times are IST."
        actions={
          <Suspense fallback={null}>
            <HeaderActions />
          </Suspense>
        }
      />
      <Suspense fallback={<ListSkeleton rows={6} />}>
        <MeetsContent searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function HeaderActions() {
  const viewer = await requireViewer();
  return (
    <>
      <Button asChild variant="secondary">
        <Link href="/meets/me">
          <UserCheck /> My attendance
        </Link>
      </Button>
      {can(viewer, "meet.create") ? (
        <Button asChild>
          <Link href="/meets/new">
            <Plus /> Schedule a meet
          </Link>
        </Button>
      ) : null}
    </>
  );
}

const DAY = 86_400_000;

function dayIndex(d: Date) {
  const p = istParts(d);
  return Date.UTC(p.year, p.month - 1, p.day) / DAY;
}

function groupUpcoming(items: MeetListItem[], now: Date) {
  const today = dayIndex(now);
  const groups: { label: string; items: MeetListItem[] }[] = [];
  for (const m of items) {
    const diff = dayIndex(m.startsAt) - today;
    const label = diff <= 0 ? "Today" : diff === 1 ? "Tomorrow" : diff < 7 ? "This week" : "Later";
    const g = groups.at(-1);
    if (g?.label === label) g.items.push(m);
    else groups.push({ label, items: [m] });
  }
  return groups;
}

const monthFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  month: "long",
  year: "numeric",
});

function groupPast(items: MeetListItem[]) {
  const groups: { label: string; items: MeetListItem[] }[] = [];
  for (const m of items) {
    const label = monthFmt.format(m.startsAt);
    const g = groups.at(-1);
    if (g?.label === label) g.items.push(m);
    else groups.push({ label, items: [m] });
  }
  return groups;
}

async function MeetsContent({ searchParams }: { searchParams: Promise<SP> }) {
  const viewer = await requireViewer();
  const sp = await searchParams;
  const tab = oneOf(sp, "tab", ["upcoming", "past"] as const) ?? "upcoming";
  const type = str(sp, "type");
  const now = new Date();
  const [items, settings, queue] = await Promise.all([
    listMeets(viewer, { tab, type, now }),
    getSettings(),
    getAttendanceAdminQueue(viewer, now),
  ]);
  const groups = tab === "upcoming" ? groupUpcoming(items, now) : groupPast(items);
  const base = tab === "past" ? { tab: "past" } : {};

  return (
    <>
      {queue || can(viewer, "attendance.view_all") ? (
        <div className="mb-4 flex flex-wrap gap-2">
          {queue && can(viewer, "attendance.excuse_review") ? (
            <Button asChild variant="secondary" size="sm">
              <Link href="/meets/excuses">
                <Inbox /> Reasons to review
                <span className="tabular rounded-full bg-surface-sunken px-1.5 text-xs">
                  {queue.pendingExcuses}
                </span>
              </Link>
            </Button>
          ) : null}
          {queue && queue.meetsToFinalize > 0 ? (
            <Button asChild variant="secondary" size="sm">
              <Link href="/meets?tab=past">
                <CalendarDays /> Attendance to take
                <span className="tabular rounded-full bg-accent-soft px-1.5 text-xs text-accent-ink">
                  {queue.meetsToFinalize}
                </span>
              </Link>
            </Button>
          ) : null}
          {can(viewer, "attendance.view_all") ? (
            <Button asChild variant="secondary" size="sm">
              <Link href="/meets/stats">
                <ChartNoAxesColumn /> Attendance stats
              </Link>
            </Button>
          ) : null}
        </div>
      ) : null}

      <LinkTabs
        label="Meets"
        items={[
          {
            href: withParam("/meets", type ? { type } : {}, "tab", null),
            label: "Upcoming",
            active: tab === "upcoming",
          },
          {
            href: withParam("/meets", type ? { type } : {}, "tab", "past"),
            label: "Past",
            active: tab === "past",
          },
        ]}
      />
      <FilterRow className="mb-4">
        {settings.meetTypes.map((t) => (
          <FilterChip
            key={t.key}
            href={withParam(
              "/meets",
              { ...base, ...(type ? { type } : {}) },
              "type",
              type === t.key ? null : t.key,
            )}
            active={type === t.key}
          >
            {t.label}
          </FilterChip>
        ))}
      </FilterRow>

      {items.length === 0 ? (
        tab === "upcoming" ? (
          <EmptyState
            icon={CalendarDays}
            title={type ? "Nothing like that coming up" : "No meets this week. Go build something."}
            body={
              can(viewer, "meet.create")
                ? "Schedule one and the audience gets a heads-up."
                : "New meets show up here, and on Home when you're expected."
            }
            action={
              can(viewer, "meet.create") ? (
                <Button asChild>
                  <Link href="/meets/new">
                    <Plus /> Schedule a meet
                  </Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <EmptyState
            icon={CalendarDays}
            title="Nothing here yet"
            body="Past meets and their headcounts land here once they happen."
          />
        )
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map((g) => (
            <section key={g.label} aria-label={g.label}>
              <h2 className="mb-2 text-sm font-medium text-fg-muted">{g.label}</h2>
              <ListGroup>
                {g.items.map((m) => (
                  <MeetRow key={m.id} meet={m} />
                ))}
              </ListGroup>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
