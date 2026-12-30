import { Users } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { FilterChip, FilterRow, withParam } from "@/components/shared/filter-link";
import { SearchInput } from "@/components/shared/search-input";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { ListSkeleton } from "@/components/ui/skeleton";
import { LinkTabs } from "@/components/ui/tabs";
import { MyLearningList } from "@/features/learning/my-learning";
import { TeamProgress } from "@/features/learning/team-progress";
import { istDateString } from "@/lib/dates";
import { countProgress } from "@/lib/schemas/learning";
import { oneOf, str, type SP } from "@/lib/search-params";
import { can } from "@/server/authz/access";
import { requireViewer } from "@/server/authz/viewer";
import {
  getMyLearning,
  listLearnerProgress,
  type LearnerScope,
  type LearnerSort,
} from "@/server/data/learning";

export const metadata: Metadata = { title: "Learning" };

const SORTS: { value: LearnerSort; label: string }[] = [
  { value: "nudge", label: "Needs a nudge" },
  { value: "progress", label: "Most progress" },
  { value: "activity", label: "Recently active" },
  { value: "name", label: "Name" },
];

export default function LearningPage(props: PageProps<"/learning">) {
  return (
    <>
      <PageHeader
        title="Learning"
        description="Your checklist from the people helping you level up. Only you, co-heads and council can see your progress."
      />
      <Suspense fallback={<ListSkeleton rows={5} />}>
        <Content searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function Content({ searchParams }: { searchParams: Promise<SP> }) {
  const viewer = await requireViewer();
  const sp = await searchParams;
  const now = new Date();
  const today = istDateString(now);
  const canTeam = can(viewer, "learning.view_all");
  const view = canTeam && str(sp, "view") === "team" ? "team" : "mine";

  const tabs = canTeam ? (
    <LinkTabs
      label="Learning views"
      items={[
        { href: "/learning", label: "My learning", active: view === "mine" },
        { href: "/learning?view=team", label: "1st-year progress", active: view === "team" },
      ]}
    />
  ) : null;

  if (view === "mine") {
    const { entries } = await getMyLearning(viewer);
    return (
      <>
        {tabs}
        <MyLearningList entries={entries} today={today} />
      </>
    );
  }

  const sort =
    oneOf(
      sp,
      "sort",
      SORTS.map((s) => s.value),
    ) ?? "nudge";
  const scope: LearnerScope = str(sp, "scope") === "all" ? "all" : "first_years";
  const rows = (await listLearnerProgress(viewer, { q: str(sp, "q"), sort, scope }, now)) ?? [];
  const totals = countProgress(rows.flatMap((r) => r.entries.map((e) => e.status)));
  const nudges = rows.filter((r) => r.needsNudge).length;

  return (
    <>
      {tabs}
      <Suspense fallback={<div className="mb-3 h-11" />}>
        <SearchInput placeholder="Search by name" className="mb-3" />
      </Suspense>
      <FilterRow className="mb-2">
        {SORTS.map((s) => (
          <FilterChip
            key={s.value}
            href={withParam("/learning", sp, "sort", s.value === "nudge" ? null : s.value)}
            active={sort === s.value}
          >
            {s.label}
          </FilterChip>
        ))}
      </FilterRow>
      <FilterRow className="mb-4">
        <FilterChip href={withParam("/learning", sp, "scope", null)} active={scope === "first_years"}>
          1st years
        </FilterChip>
        <FilterChip href={withParam("/learning", sp, "scope", "all")} active={scope === "all"}>
          Everyone with a list
        </FilterChip>
      </FilterRow>
      <p className="tabular mb-3 text-sm text-fg-subtle" aria-live="polite">
        {rows.length} {rows.length === 1 ? "person" : "people"} · {totals.completed} of {totals.total} items
        done
        {totals.total ? ` (${totals.percent}%)` : ""}
        {nudges ? ` · ${nudges} might need a hand` : ""}
      </p>
      {rows.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Nobody here"
          body={str(sp, "q") ? "No one matches that name." : "No active 1st years yet."}
        />
      ) : (
        <TeamProgress rows={rows} canManage={can(viewer, "learning.manage")} today={today} now={now} />
      )}
    </>
  );
}
