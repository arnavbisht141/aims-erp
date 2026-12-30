import { Rocket } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FilterChip, FilterRow, withParam } from "@/components/shared/filter-link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { ShowcaseCard } from "@/features/projects/project-card";
import { ProjectTabs } from "@/features/projects/project-tabs";
import { pluralise } from "@/lib/format";
import { str, type SP } from "@/lib/search-params";
import { requireViewer } from "@/server/authz/viewer";
import { getProjectTabCounts, listPopularProjectTags, listProjects } from "@/server/data/projects";

export const metadata: Metadata = { title: "Showcase" };

/** The society's portfolio (D-016): every shipped project, newest first. Internal only for now (Open C16). */
export default function ShowcasePage(props: PageProps<"/projects/showcase">) {
  return (
    <>
      <PageHeader
        title="Projects"
        description="Build something real, find your people, ship it to the showcase."
      />
      <Suspense fallback={<GallerySkeleton />}>
        <Gallery searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function Gallery({ searchParams }: { searchParams: Promise<SP> }) {
  const viewer = await requireViewer();
  const sp = await searchParams;
  const tag = str(sp, "tag");
  const [projects, counts, tags] = await Promise.all([
    listProjects(viewer, { tab: "showcase", tag }),
    getProjectTabCounts(viewer),
    listPopularProjectTags(viewer, 10),
  ]);
  const builders = new Set(
    projects.flatMap((p) => p.team.filter((m) => m.role !== "mentor").map((m) => m.id)),
  );

  return (
    <>
      <ProjectTabs active="showcase" counts={counts} />
      {projects.length > 0 ? (
        <p className="mb-4 text-sm text-fg-muted">
          <span className="tabular font-medium text-fg">{pluralise(projects.length, "project")}</span> shipped
          by <span className="tabular font-medium text-fg">{pluralise(builders.size, "builder")}</span>
          {tag ? ` tagged ${tag}` : ""}.
        </p>
      ) : null}
      {tags.length ? (
        <FilterRow className="mb-5">
          {tags.map((t) => (
            <FilterChip
              key={t}
              href={withParam("/projects/showcase", sp, "tag", tag === t ? null : t)}
              active={tag === t}
            >
              {t}
            </FilterChip>
          ))}
        </FilterRow>
      ) : null}
      {projects.length === 0 ? (
        <EmptyState
          icon={Rocket}
          title={tag ? "Nothing shipped with that tag yet" : "The showcase is waiting for its first project"}
          body="Ship something and it lands here, with your whole team on the card."
          action={
            <Button asChild variant="secondary">
              <Link href="/projects">Browse active projects</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <ShowcaseCard key={p.id} p={p} />
          ))}
        </div>
      )}
    </>
  );
}

function GallerySkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Loading">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-xl border border-border bg-surface">
          <Skeleton className="aspect-[16/9] w-full rounded-none" />
          <div className="flex flex-col gap-2 p-4">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-4 w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}
