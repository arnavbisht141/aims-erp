import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { SectionHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { AdminHeader } from "@/features/admin/admin-header";
import { formatDate } from "@/lib/dates";
import { yearLabel } from "@/lib/tiers";
import { can, requireViewer } from "@/server/authz/viewer";
import { getSocietyHealth } from "@/server/data/admin";

export const metadata: Metadata = { title: "Society health" };

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

export default function HealthPage() {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <HealthContent />
    </Suspense>
  );
}

/**
 * Adoption is the success metric (docs/modules/11), so it leads. Plain numbers with thin bars,
 * every figure printed as text: the bars are decoration for scanning, the text is the data.
 */
async function HealthContent() {
  const viewer = await requireViewer();
  if (!can(viewer, "audit.view")) return <NotForYou who="the council" />;
  const h = await getSocietyHealth(viewer);
  const apps = h.applications;
  const appRows = [
    { label: "Applied", value: apps.applied },
    { label: "Shortlisted", value: apps.shortlisted },
    { label: "Selected", value: apps.selected },
    { label: "Not selected", value: apps.rejected },
  ];
  const appMax = Math.max(1, ...appRows.map((r) => r.value));

  return (
    <div className="max-w-2xl">
      <AdminHeader
        title="Society health"
        description="Is AIMS actually using this? Numbers are live; “this week” means the last 7 days."
      />

      <section className="mb-10" aria-labelledby="h-active">
        <h2 id="h-active" className="text-sm font-medium text-fg-muted">
          Active this week
        </h2>
        <p className="tabular mt-1 font-display text-5xl font-semibold tracking-tight">
          {h.weeklyActive}
          <span className="ml-2 align-baseline text-lg font-normal text-fg-muted">
            of {h.currentMembers} current members
          </span>
        </p>
        <p className="mt-1 text-sm text-fg-subtle">
          {pct(h.weeklyActive, h.currentMembers)}% of current members opened the app.{" "}
          {h.alumniActive ? `${h.alumniActive} ${h.alumniActive === 1 ? "alum" : "alumni"} too.` : ""}
        </p>
        <ul className="mt-5 flex flex-col gap-3">
          {h.byYear.map((y) => (
            <MeterRow
              key={y.year}
              label={yearLabel(y.year)}
              figure={`${y.active} of ${y.total}`}
              value={y.active}
              max={y.total}
            />
          ))}
        </ul>
      </section>

      <Block title="Meets and attendance">
        <Stats
          items={[
            { label: "Meets this month", value: h.meetsThisMonth },
            {
              label: "Average attendance, last 90 days",
              value: h.attendance.average === null ? "No data" : `${Math.round(h.attendance.average * 100)}%`,
              note: h.attendance.meets
                ? `across ${h.attendance.meets} ${h.attendance.meets === 1 ? "meet" : "meets"} that count`
                : undefined,
            },
          ]}
        />
        {h.attendance.average !== null ? (
          <div className="mt-3">
            <Bar value={h.attendance.average} max={1} />
          </div>
        ) : null}
      </Block>

      <Block title="Projects">
        <Stats
          items={[
            { label: "Proposed, waiting", value: h.projects.proposed },
            { label: "Active", value: h.projects.active },
            { label: "Completed", value: h.projects.completed },
          ]}
        />
      </Block>

      <Block title="Opportunities and outcomes">
        <Stats items={[{ label: "Opportunities posted this month", value: h.opportunitiesThisMonth }]} />
        <p className="mt-5 mb-3 text-sm text-fg-muted">Applications tracked since {formatDate(apps.since)}</p>
        <ul className="flex flex-col gap-3">
          {appRows.map((r) => (
            <MeterRow key={r.label} label={r.label} figure={String(r.value)} value={r.value} max={appMax} />
          ))}
        </ul>
      </Block>
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-10 border-t border-border pt-6">
      <SectionHeader title={title} />
      {children}
    </section>
  );
}

function Stats({ items }: { items: { label: string; value: number | string; note?: string }[] }) {
  return (
    <dl className="flex flex-wrap gap-x-10 gap-y-4">
      {items.map((i) => (
        <div key={i.label}>
          <dt className="text-sm text-fg-muted">{i.label}</dt>
          <dd className="tabular mt-0.5 text-2xl font-semibold">{i.value}</dd>
          {i.note ? <dd className="text-xs text-fg-subtle">{i.note}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

/** Name, bar and figure in one row; the bar drops under the name on narrow screens. */
function MeterRow({
  label,
  figure,
  value,
  max,
}: {
  label: string;
  figure: string;
  value: number;
  max: number;
}) {
  return (
    <li className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[7rem_1fr_5rem]">
      <span className="text-sm">{label}</span>
      <span className="order-last col-span-2 sm:order-none sm:col-span-1">
        <Bar value={value} max={max} />
      </span>
      <span className="tabular text-right text-sm text-fg-muted">{figure}</span>
    </li>
  );
}

/** Thin meter: accent fill on a lighter step of the same hue (tokens adapt to dark mode). */
function Bar({ value, max }: { value: number; max: number }) {
  const width = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <span aria-hidden className="block h-2 overflow-hidden rounded-full bg-accent-soft">
      <span className="block h-full rounded-full bg-accent" style={{ width: `${width}%` }} />
    </span>
  );
}
