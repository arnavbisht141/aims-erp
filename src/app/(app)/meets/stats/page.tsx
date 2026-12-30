import { ChartNoAxesColumn, Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FilterChip, FilterRow, ResultCount, withParam } from "@/components/shared/filter-link";
import { NotForYou } from "@/components/shared/not-for-you";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { ListSkeleton } from "@/components/ui/skeleton";
import { FLAG_STATUS } from "@/features/meets/labels";
import { formatShortDate } from "@/lib/dates";
import { oneOf, str, type SP } from "@/lib/search-params";
import { TIERS, TIER_LABELS } from "@/lib/tiers";
import { cn } from "@/lib/utils";
import { can, requireViewer } from "@/server/authz/viewer";
import { getAttendanceGrid, type GridFilters } from "@/server/data/attendance";
import { getSettings } from "@/server/data/settings";

export const metadata: Metadata = { title: "Attendance stats" };

const TONE_TEXT = {
  success: "text-success",
  info: "text-info",
  warning: "text-warning",
  danger: "text-danger",
  neutral: "text-fg-subtle",
  accent: "text-accent-ink",
  outline: "text-fg-subtle",
} as const;

function parseGridFilters(sp: SP): GridFilters {
  const year = Number(str(sp, "year"));
  const below = Number(str(sp, "below"));
  return {
    tier: oneOf(sp, "tier", TIERS),
    year: year >= 1 && year <= 4 ? year : undefined,
    type: str(sp, "type"),
    below: below > 0 && below <= 100 ? below : undefined,
    range: oneOf(sp, "range", ["year", "all"] as const) ?? "year",
  };
}

export default function StatsPage(props: PageProps<"/meets/stats">) {
  return (
    <>
      <PageHeader
        eyebrow={
          <Link href="/meets" className="hover:underline">
            Meets
          </Link>
        }
        title="Attendance stats"
        description="Attended out of expected, for meets that count. Accepted reasons are left out. No streaks, no shaming."
      />
      <Suspense fallback={<ListSkeleton rows={8} />}>
        <Grid searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function Grid({ searchParams }: { searchParams: Promise<SP> }) {
  const viewer = await requireViewer();
  if (!can(viewer, "attendance.view_all"))
    return <NotForYou who="co-heads, council, honorable and attendance managers" />;
  const sp = await searchParams;
  const filters = parseGridFilters(sp);
  const [grid, settings] = await Promise.all([getAttendanceGrid(viewer, filters), getSettings()]);
  const typeLabel = new Map(settings.meetTypes.map((t) => [t.key, t.label]));
  const exportHref = withParam("/meets/stats/export", sp, "_", null);
  const filtered = Boolean(
    filters.tier || filters.year || filters.type || filters.below || filters.range === "all",
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <FilterRow>
          <FilterChip
            href={withParam("/meets/stats", sp, "range", filters.range === "all" ? null : "all")}
            active={filters.range === "all"}
          >
            All time
          </FilterChip>
          <FilterChip
            href={withParam("/meets/stats", sp, "below", filters.below ? null : "75")}
            active={Boolean(filters.below)}
          >
            Below 75%
          </FilterChip>
          {[1, 2, 3, 4].map((y) => (
            <FilterChip
              key={y}
              href={withParam("/meets/stats", sp, "year", filters.year === y ? null : String(y))}
              active={filters.year === y}
            >
              {y}
              {["st", "nd", "rd", "th"][y - 1]} year
            </FilterChip>
          ))}
          {TIERS.map((t) => (
            <FilterChip
              key={t}
              href={withParam("/meets/stats", sp, "tier", filters.tier === t ? null : t)}
              active={filters.tier === t}
            >
              {TIER_LABELS[t]}
            </FilterChip>
          ))}
        </FilterRow>
        <FilterRow>
          {settings.meetTypes.map((t) => (
            <FilterChip
              key={t.key}
              href={withParam("/meets/stats", sp, "type", filters.type === t.key ? null : t.key)}
              active={filters.type === t.key}
            >
              {t.label}
            </FilterChip>
          ))}
        </FilterRow>
      </div>
      <div className="flex items-center justify-between gap-3">
        <ResultCount
          count={grid.rows.length}
          noun={["member", "members"]}
          clearHref={filtered ? "/meets/stats" : null}
        />
        <Button asChild variant="secondary" size="sm">
          <a href={exportHref} download>
            <Download /> CSV
          </a>
        </Button>
      </div>

      {grid.rows.length === 0 ? (
        <EmptyState
          icon={ChartNoAxesColumn}
          title="Nobody matches"
          body={grid.meets.length ? "Try fewer filters." : "No meets with attendance in this range yet."}
        />
      ) : (
        <>
          {/* Phones: one row per person. */}
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface lg:hidden">
            {grid.rows.map((r) => (
              <li key={r.member.id} className="flex min-h-14 items-center gap-3 px-4 py-2">
                <Avatar name={r.member.name} src={r.member.avatarUrl} size="sm" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{r.member.name}</span>
                <span className="tabular text-sm text-fg-muted">
                  {r.stats.attended}/{r.stats.expected}
                </span>
                <span
                  className={cn(
                    "tabular w-12 text-right text-sm font-semibold",
                    r.stats.percent !== null && r.stats.percent < 50 && "text-danger",
                  )}
                >
                  {r.stats.percent === null ? "–" : `${r.stats.percent}%`}
                </span>
              </li>
            ))}
          </ul>
          {/* Desktop: the member × meet grid. */}
          <div className="hidden overflow-x-auto rounded-xl border border-border bg-surface lg:block">
            <table className="min-w-full border-collapse text-sm">
              <caption className="sr-only">Attendance by member and meet</caption>
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className="sticky left-0 z-10 bg-surface px-4 py-2 text-left font-medium">
                    Member
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Rate
                  </th>
                  {grid.meets.map((m) => (
                    <th key={m.id} scope="col" className="px-1 py-2 text-center font-normal text-fg-subtle">
                      <Link
                        href={`/meets/${m.id}`}
                        title={`${m.title} (${typeLabel.get(m.type) ?? m.type})`}
                        className="flex flex-col items-center hover:text-fg"
                      >
                        <span className="tabular">{formatShortDate(m.startsAt)}</span>
                        <span className="text-xs">{(typeLabel.get(m.type) ?? m.type).slice(0, 8)}</span>
                      </Link>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grid.rows.map((r) => (
                  <tr
                    key={r.member.id}
                    className="border-b border-border last:border-0 hover:bg-surface-sunken/60"
                  >
                    <th
                      scope="row"
                      className="sticky left-0 z-10 bg-surface px-4 py-2 text-left font-medium whitespace-nowrap"
                    >
                      {r.member.name}
                    </th>
                    <td className="tabular px-3 py-2 text-right whitespace-nowrap">
                      <span
                        className={cn(
                          "font-semibold",
                          r.stats.percent !== null && r.stats.percent < 50 && "text-danger",
                        )}
                      >
                        {r.stats.percent === null ? "–" : `${r.stats.percent}%`}
                      </span>{" "}
                      <span className="text-fg-subtle">
                        {r.stats.attended}/{r.stats.expected}
                      </span>
                    </td>
                    {grid.meets.map((m) => {
                      const flag = r.cells[m.id];
                      if (!flag) {
                        return (
                          <td key={m.id} className="px-1 py-2 text-center text-fg-subtle">
                            <span aria-hidden>·</span>
                            <span className="sr-only">Not expected</span>
                          </td>
                        );
                      }
                      const def = FLAG_STATUS[flag];
                      const Icon = def.icon;
                      return (
                        <td key={m.id} className="px-1 py-2 text-center" title={def.label}>
                          <Icon className={cn("mx-auto size-4", TONE_TEXT[def.tone])} aria-hidden />
                          <span className="sr-only">{def.label}</span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="hidden flex-wrap gap-4 text-sm text-fg-muted lg:flex" aria-label="Legend">
            {Object.values(FLAG_STATUS).map((def) => {
              const Icon = def.icon;
              return (
                <li key={def.label} className="flex items-center gap-1.5">
                  <Icon className={cn("size-4", TONE_TEXT[def.tone])} aria-hidden /> {def.label}
                </li>
              );
            })}
            <li className="flex items-center gap-1.5">
              <span aria-hidden>·</span> Not expected
            </li>
          </ul>
        </>
      )}
    </div>
  );
}
