import { Briefcase, Plus, Send, Star } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FilterChip, FilterRow, ResultCount, withParam } from "@/components/shared/filter-link";
import { SearchInput } from "@/components/shared/search-input";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { ListSkeleton } from "@/components/ui/skeleton";
import { ClosingStrip, OpportunityCard } from "@/features/opportunities/opportunity-card";
import { OPPORTUNITY_TYPE_LABELS, OPPORTUNITY_TYPES } from "@/lib/schemas/opportunities";
import { bool, oneOf, str, type SP } from "@/lib/search-params";
import { requireViewer } from "@/server/authz/viewer";
import { listOpportunities, type OpportunityFilters } from "@/server/data/opportunities";

export const metadata: Metadata = { title: "Opportunities" };

export default function OpportunitiesPage(props: PageProps<"/opportunities">) {
  return (
    <>
      <PageHeader
        title="Opportunities"
        description="Internships, hackathons, research and more, posted by members. Save one and we'll remind you before it closes."
        actions={
          <Button asChild>
            <Link href="/opportunities/new">
              <Plus /> Post one
            </Link>
          </Button>
        }
      />
      <Suspense fallback={<div className="mb-3 h-11" />}>
        <SearchInput placeholder="Search titles, organisations, tags" className="mb-3" />
      </Suspense>
      <Suspense fallback={<ListSkeleton rows={6} />}>
        <Board searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function Board({ searchParams }: { searchParams: Promise<SP> }) {
  const viewer = await requireViewer();
  const sp = await searchParams;
  const now = new Date();
  const filters: OpportunityFilters = {
    q: str(sp, "q"),
    type: oneOf(sp, "type", OPPORTUNITY_TYPES),
    tag: str(sp, "tag"),
    remote: bool(sp, "remote"),
    saved: bool(sp, "saved"),
    applied: bool(sp, "applied"),
    eligible: bool(sp, "eligible"),
    expired: bool(sp, "expired"),
    hidden: bool(sp, "hidden"),
    reported: bool(sp, "reported"),
  };
  const { items, closingThisWeek, popularTags, moderation } = await listOpportunities(viewer, filters, now);
  const filtered = Object.values(filters).some(Boolean);
  const toggle = (key: string, on: boolean) => withParam("/opportunities", sp, key, on ? null : "1");

  return (
    <>
      <FilterRow className="mb-2">
        <FilterChip href={toggle("saved", !!filters.saved)} active={!!filters.saved}>
          <Star className="size-4" aria-hidden /> Saved
        </FilterChip>
        <FilterChip href={toggle("applied", !!filters.applied)} active={!!filters.applied}>
          <Send className="size-4" aria-hidden /> Applied
        </FilterChip>
        <FilterChip href={toggle("eligible", !!filters.eligible)} active={!!filters.eligible}>
          For my year
        </FilterChip>
        <FilterChip href={toggle("remote", !!filters.remote)} active={!!filters.remote}>
          Remote
        </FilterChip>
        {OPPORTUNITY_TYPES.map((t) => (
          <FilterChip
            key={t}
            href={withParam("/opportunities", sp, "type", filters.type === t ? null : t)}
            active={filters.type === t}
          >
            {OPPORTUNITY_TYPE_LABELS[t]}
          </FilterChip>
        ))}
        <FilterChip href={toggle("expired", !!filters.expired)} active={!!filters.expired}>
          Show closed
        </FilterChip>
        {moderation ? (
          <>
            <FilterChip href={toggle("reported", !!filters.reported)} active={!!filters.reported}>
              Reported · {moderation.reported}
            </FilterChip>
            <FilterChip href={toggle("hidden", !!filters.hidden)} active={!!filters.hidden}>
              Hidden · {moderation.hidden}
            </FilterChip>
          </>
        ) : null}
      </FilterRow>
      {popularTags.length || filters.tag ? (
        <FilterRow className="mb-4">
          {(filters.tag && !popularTags.some((t) => t.toLowerCase() === filters.tag?.toLowerCase())
            ? [filters.tag, ...popularTags]
            : popularTags
          ).map((t) => {
            const active = filters.tag?.toLowerCase() === t.toLowerCase();
            return (
              <FilterChip
                key={t}
                href={withParam("/opportunities", sp, "tag", active ? null : t)}
                active={active}
              >
                {t}
              </FilterChip>
            );
          })}
        </FilterRow>
      ) : (
        <div className="mb-4" />
      )}

      {!filtered ? <ClosingStrip items={closingThisWeek} now={now} /> : null}

      <ResultCount
        count={items.length}
        noun={["opportunity", "opportunities"]}
        clearHref={filtered ? "/opportunities" : null}
      />
      {items.length === 0 ? (
        <Empty filters={filters} filtered={filtered} />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {items.map((o) => (
            <OpportunityCard key={o.id} o={o} now={now} />
          ))}
        </div>
      )}
    </>
  );
}

function Empty({ filters, filtered }: { filters: OpportunityFilters; filtered: boolean }) {
  if (filters.saved) {
    return (
      <EmptyState
        icon={Star}
        title="Nothing saved yet"
        body="Tap Save on anything you might apply to. We'll remind you 3 days and 1 day before it closes."
      />
    );
  }
  if (filters.applied) {
    return (
      <EmptyState
        icon={Send}
        title="Not tracking any applications"
        body="Applied somewhere? Mark it on the opportunity to keep track. Only you and council see your status."
      />
    );
  }
  if (filtered) {
    return (
      <EmptyState
        icon={Briefcase}
        title="Nothing matches that"
        body="Try fewer filters, or include closed ones."
      />
    );
  }
  return (
    <EmptyState
      icon={Briefcase}
      title="No opportunities yet"
      body="Seen an internship or hackathon worth sharing? Post it. Takes a minute."
      action={
        <Button asChild>
          <Link href="/opportunities/new">
            <Plus /> Post one
          </Link>
        </Button>
      }
    />
  );
}
