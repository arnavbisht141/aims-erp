import { Users } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { FilterChip, FilterRow, ResultCount, withParam } from "@/components/shared/filter-link";
import { SearchInput } from "@/components/shared/search-input";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { ListSkeleton } from "@/components/ui/skeleton";
import { PersonRow, PersonTile } from "@/features/people/person-card";
import { bool, list, oneOf, str, type SP } from "@/lib/search-params";
import { TIERS, TIER_LABELS } from "@/lib/tiers";
import { requireViewer } from "@/server/authz/viewer";
import { listPeople } from "@/server/data/people";

export const metadata: Metadata = { title: "People" };

export default function PeoplePage(props: PageProps<"/people">) {
  return (
    <>
      <PageHeader title="People" description="Find who knows what. Tap a skill to see everyone with it." />
      <Suspense fallback={<div className="h-11" />}>
        <SearchInput placeholder="Search names, skills, interests" className="mb-3" />
      </Suspense>
      <Suspense fallback={<ListSkeleton rows={8} />}>
        <Directory searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function Directory({ searchParams }: { searchParams: Promise<SP> }) {
  const viewer = await requireViewer();
  const sp = await searchParams;
  const tier = oneOf(sp, "tier", TIERS);
  const skills = list(sp, "skill");
  const collab = bool(sp, "collab");
  const q = str(sp, "q");
  const people = await listPeople(viewer, { q, tier, skills, collab });
  const filtered = Boolean(q || tier || skills.length || collab);

  return (
    <>
      <FilterRow className="mb-4">
        <FilterChip href={withParam("/people", sp, "collab", collab ? null : "1")} active={collab}>
          Open to collab
        </FilterChip>
        {TIERS.map((t) => (
          <FilterChip
            key={t}
            href={withParam("/people", sp, "tier", tier === t ? null : t)}
            active={tier === t}
          >
            {TIER_LABELS[t]}
          </FilterChip>
        ))}
        {skills.map((s) => (
          <FilterChip
            key={s}
            href={withParam("/people", sp, "skill", skills.filter((x) => x !== s).join(",") || null)}
            active
          >
            {s} ×
          </FilterChip>
        ))}
      </FilterRow>
      <ResultCount
        count={people.length}
        noun={["person", "people"]}
        clearHref={filtered ? "/people" : null}
      />
      {people.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Nobody matches that"
          body="Try fewer filters, or a different skill."
        />
      ) : (
        <>
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface sm:hidden">
            {people.map((p) => (
              <PersonRow key={p.id} p={p} />
            ))}
          </div>
          <div className="hidden gap-3 sm:grid sm:grid-cols-2 lg:grid-cols-3">
            {people.map((p) => (
              <PersonTile key={p.id} p={p} />
            ))}
          </div>
        </>
      )}
    </>
  );
}
