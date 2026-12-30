import { Bookmark, GraduationCap, Inbox, Library, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FilterChip, FilterRow, ResultCount, withParam } from "@/components/shared/filter-link";
import { SearchInput } from "@/components/shared/search-input";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { ListSkeleton } from "@/components/ui/skeleton";
import { LinkTabs } from "@/components/ui/tabs";
import { ParamSelect } from "@/features/resources/param-select";
import { ResourceCard } from "@/features/resources/resource-card";
import { ReviewActions } from "@/features/resources/resource-actions";
import { formatDate } from "@/lib/dates";
import { hostname } from "@/lib/format";
import { RESOURCE_TYPE_LABELS, RESOURCE_TYPES } from "@/lib/schemas/resources";
import { bool, oneOf, str, type SP } from "@/lib/search-params";
import { can } from "@/server/authz/access";
import { requireViewer } from "@/server/authz/viewer";
import {
  listResources,
  type ResourceCard as ResourceCardData,
  type ResourceFilters,
} from "@/server/data/resources";
import { getSettings } from "@/server/data/settings";

export const metadata: Metadata = { title: "Resources" };

export default function ResourcesPage(props: PageProps<"/resources">) {
  return (
    <>
      <PageHeader
        title="Resources"
        description="The AIMS library: papers, courses, videos and tools members actually rate."
        actions={
          <Button asChild>
            <Link href="/resources/new">
              <Plus /> Suggest one
            </Link>
          </Button>
        }
      />
      <Suspense fallback={<ListSkeleton rows={6} />}>
        <LibraryView searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function LibraryView({ searchParams }: { searchParams: Promise<SP> }) {
  const viewer = await requireViewer();
  const sp = await searchParams;
  const reviewer = can(viewer, "resource.review");
  const status = oneOf(sp, "status", ["pending", "mine"] as const);
  // Non-reviewers asking for the queue get their own suggestions instead.
  const view = status === "pending" ? (reviewer ? "pending" : "mine") : (status ?? "library");
  const filters: ResourceFilters = {
    view,
    q: str(sp, "q"),
    type: oneOf(sp, "type", RESOURCE_TYPES),
    topic: str(sp, "topic"),
    assigned: bool(sp, "assigned"),
    saved: bool(sp, "saved"),
  };
  const [{ items, pendingCount, mineCount }, settings] = await Promise.all([
    listResources(viewer, filters),
    getSettings(),
  ]);
  const filtered = Boolean(filters.q || filters.type || filters.topic || filters.assigned || filters.saved);
  const base = view === "library" ? "/resources" : `/resources?status=${view}`;
  const toggle = (key: string, on: boolean) => withParam("/resources", sp, key, on ? null : "1");

  return (
    <>
      <LinkTabs
        label="Library views"
        items={[
          { href: "/resources", label: "Library", active: view === "library" },
          {
            href: "/resources?status=mine",
            label: "My suggestions",
            count: mineCount,
            active: view === "mine",
          },
          ...(reviewer
            ? [
                {
                  href: "/resources?status=pending",
                  label: "Review queue",
                  count: pendingCount ?? 0,
                  active: view === "pending",
                },
              ]
            : []),
        ]}
      />

      {view === "library" && pendingCount ? (
        <div className="mb-4 flex items-center gap-3 rounded-xl border border-border bg-surface p-4">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-ink">
            <Inbox className="size-5" aria-hidden />
          </span>
          <p className="min-w-0 flex-1 text-sm font-medium">
            {pendingCount === 1
              ? "1 suggestion waiting for review"
              : `${pendingCount} suggestions waiting for review`}
          </p>
          <Button asChild variant="soft" size="sm">
            <Link href="/resources?status=pending">Review</Link>
          </Button>
        </div>
      ) : null}

      <Suspense fallback={<div className="mb-3 h-11" />}>
        <SearchInput placeholder="Search title, description or topic" className="mb-3" />
      </Suspense>
      <FilterRow className="mb-4">
        {view === "library" ? (
          <>
            <FilterChip href={toggle("assigned", !!filters.assigned)} active={!!filters.assigned}>
              <GraduationCap className="size-4" aria-hidden /> Assigned to me
            </FilterChip>
            <FilterChip href={toggle("saved", !!filters.saved)} active={!!filters.saved}>
              <Bookmark className="size-4" aria-hidden /> Saved
            </FilterChip>
          </>
        ) : null}
        <Suspense fallback={null}>
          <ParamSelect param="topic" label="Topic" allLabel="All topics" options={settings.resourceTopics} />
        </Suspense>
        {RESOURCE_TYPES.map((t) => (
          <FilterChip
            key={t}
            href={withParam("/resources", sp, "type", filters.type === t ? null : t)}
            active={filters.type === t}
          >
            {RESOURCE_TYPE_LABELS[t]}
          </FilterChip>
        ))}
      </FilterRow>

      <ResultCount
        count={items.length}
        noun={
          filtered
            ? ["resource matches your filters", "resources match your filters"]
            : ["resource", "resources"]
        }
        clearHref={filtered ? base : null}
      />

      {items.length === 0 ? (
        <Empty view={view} filters={filters} filtered={filtered} />
      ) : view === "pending" ? (
        <ul className="flex flex-col gap-3">
          {items.map((r) => (
            <PendingRow key={r.id} r={r} />
          ))}
        </ul>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {items.map((r) => (
            <ResourceCard key={r.id} r={r} />
          ))}
        </div>
      )}
    </>
  );
}

/** Review queue row: read it, open it, decide, without leaving the list. */
function PendingRow({ r }: { r: ResourceCardData }) {
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <Link href={`/resources/${r.id}`} className="line-clamp-2 font-medium hover:underline">
          {r.title}
        </Link>
        <p className="mt-0.5 truncate text-sm text-fg-subtle">
          {RESOURCE_TYPE_LABELS[r.type]} · {r.topic} · {r.siteName ?? hostname(r.url)}
        </p>
        <p className="mt-1 text-xs text-fg-subtle">
          {r.submittedBy ? `From ${r.submittedBy.name}` : "From a former member"} · {formatDate(r.createdAt)}
        </p>
      </div>
      <ReviewActions id={r.id} title={r.title} compact />
    </li>
  );
}

function Empty({ view, filters, filtered }: { view: string; filters: ResourceFilters; filtered: boolean }) {
  if (view === "pending" && !filtered) {
    return <EmptyState icon={Inbox} title="All caught up" body="No suggestions waiting for review." />;
  }
  if (view === "mine" && !filtered) {
    return (
      <EmptyState
        icon={Library}
        title="You haven't suggested anything yet"
        body="Found a paper, course or tool that helped? Share it with everyone."
        action={
          <Button asChild>
            <Link href="/resources/new">
              <Plus /> Suggest one
            </Link>
          </Button>
        }
      />
    );
  }
  if (filters.assigned && !filters.q && !filters.type && !filters.topic) {
    return (
      <EmptyState
        icon={GraduationCap}
        title="Nothing assigned to you yet"
        body="When a lead assigns you something to work through, it will show up here."
      />
    );
  }
  if (filters.saved && !filters.q && !filters.type && !filters.topic) {
    return (
      <EmptyState
        icon={Bookmark}
        title="Nothing saved yet"
        body="Tap Save on a resource to keep it here for later."
      />
    );
  }
  if (filtered) {
    return (
      <EmptyState icon={Library} title="No resources match" body="Try another topic, or clear the filters." />
    );
  }
  return (
    <EmptyState
      icon={Library}
      title="The library is empty"
      body="Be the first to add something. One good link is all it takes."
      action={
        <Button asChild>
          <Link href="/resources/new">
            <Plus /> Suggest one
          </Link>
        </Button>
      }
    />
  );
}
