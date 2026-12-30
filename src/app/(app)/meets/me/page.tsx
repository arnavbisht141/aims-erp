import { CalendarCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader, SectionHeader } from "@/components/ui/page-header";
import { ProgressRing } from "@/components/ui/progress-ring";
import { ListSkeleton } from "@/components/ui/skeleton";
import { ExcuseForm } from "@/features/meets/excuse-form";
import { DateBlock, FlagBadge } from "@/features/meets/meet-bits";
import { formatDate } from "@/lib/dates";
import { requireViewer } from "@/server/authz/viewer";
import { getMyAttendance } from "@/server/data/attendance";
import { getSettings } from "@/server/data/settings";

export const metadata: Metadata = { title: "My attendance" };

export default function MyAttendancePage() {
  return (
    <>
      <PageHeader
        eyebrow={
          <Link href="/meets" className="hover:underline">
            Meets
          </Link>
        }
        title="My attendance"
        description="Only you and the people who run attendance can see this. It's never on your profile."
      />
      <Suspense fallback={<ListSkeleton rows={6} />}>
        <Content />
      </Suspense>
    </>
  );
}

async function Content() {
  const viewer = await requireViewer();
  const now = new Date();
  const [{ stats, records, windowDays }, settings] = await Promise.all([
    getMyAttendance(viewer, now),
    getSettings(),
  ]);
  const typeLabel = new Map(settings.meetTypes.map((t) => [t.key, t.label]));
  const nudges = records.filter((r) => r.flag === "absent_none" && r.canSubmitExcuse);

  if (records.length === 0) {
    return (
      <EmptyState
        icon={CalendarCheck}
        title="No attendance yet"
        body="Once a meet you're expected at wraps up, it shows here."
      />
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <Card className="flex items-center gap-5 p-4 sm:p-6">
        <ProgressRing
          percent={stats.percent ?? 0}
          size={72}
          label={stats.percent === null ? "No meets counted yet" : `${stats.percent}% attended`}
        />
        <div className="flex flex-col gap-1">
          <p className="tabular font-display text-2xl font-semibold">
            {stats.attended} of {stats.expected} meets
          </p>
          <p className="text-sm text-fg-subtle">
            {[
              stats.excused ? `${stats.excused} excused, not counted` : null,
              stats.extras ? `${stats.extras} extra you weren't expected at` : null,
              "Optional meets don't count",
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      </Card>

      {nudges.length ? (
        <section>
          <SectionHeader title="Tell us why" count={nudges.length} />
          <ul className="flex flex-col gap-3">
            {nudges.map((r) => (
              <li
                key={r.recordId}
                className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4"
              >
                <p>
                  Missed{" "}
                  <Link href={`/meets/${r.meetId}`} className="font-medium hover:underline">
                    {r.meetTitle}
                  </Link>
                  ? Takes 10 seconds.{" "}
                  <span className="text-sm text-fg-subtle">
                    Open until {formatDate(new Date(r.endsAt.getTime() + windowDays * 86_400_000))}.
                  </span>
                </p>
                <ExcuseForm recordId={r.recordId} compact />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {stats.byType.length ? (
        <section>
          <SectionHeader title="By type" />
          <ul className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4">
            {stats.byType.map((t) => {
              const pct = t.expected ? Math.round((t.attended / t.expected) * 100) : 0;
              return (
                <li key={t.type} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">{typeLabel.get(t.type) ?? t.type}</span>
                    <span className="tabular text-fg-muted">
                      {t.attended} of {t.expected}
                    </span>
                  </div>
                  <div
                    className="h-2 overflow-hidden rounded-full bg-surface-sunken"
                    role="img"
                    aria-label={`${pct}%`}
                  >
                    <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section>
        <SectionHeader title="History" count={records.length} />
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
          {records.map((r) => (
            <li key={r.recordId}>
              <Link
                href={`/meets/${r.meetId}`}
                className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-surface-sunken"
              >
                <DateBlock date={r.startsAt} />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-sm font-medium">{r.meetTitle}</span>
                  <span className="truncate text-sm text-fg-subtle">
                    {typeLabel.get(r.type) ?? r.type}
                    {!r.countsTowardStats ? " · optional" : ""}
                    {!r.expected ? " · extra" : ""}
                  </span>
                </span>
                <FlagBadge flag={r.flag} short />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
