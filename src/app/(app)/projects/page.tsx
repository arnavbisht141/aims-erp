import { Hourglass, Plus, Rocket, Target, UsersRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FilterChip, FilterRow, ResultCount, withParam } from "@/components/shared/filter-link";
import { SearchInput } from "@/components/shared/search-input";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { ListSkeleton, Skeleton } from "@/components/ui/skeleton";
import { PROJECT_KIND_LABELS, PROJECT_KINDS, type ProjectTab } from "@/features/projects/logic";
import { OpenRolesGroup, ProjectCard } from "@/features/projects/project-card";
import { ProjectTabs } from "@/features/projects/project-tabs";
import { oneOf, str, type SP } from "@/lib/search-params";
import { can } from "@/server/authz/access";
import { requireViewer } from "@/server/authz/viewer";
import { getProjectTabCounts, listPopularProjectTags, listProjects } from "@/server/data/projects";

export const metadata: Metadata = { title: "Projects" };

const LIST_TABS = ["active", "roles", "yours", "proposals"] as const satisfies readonly ProjectTab[];

export default function ProjectsPage(props: PageProps<"/projects">) {
  return (
    <>
      <PageHeader
        title="Projects"
        description="Build something real, find your people, ship it to the showcase."
        actions={
          <Suspense fallback={<Skeleton className="h-11 w-40" />}>
            <HeaderActions />
          </Suspense>
        }
      />
      <Suspense fallback={<ListSkeleton rows={5} />}>
        <ProjectsContent searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function HeaderActions() {
  const viewer = await requireViewer();
  return (
    <>
      {can(viewer, "project.create_assigned") ? (
        <Button asChild variant="secondary">
          <Link href="/projects/new?assigned=1">
            <Target /> Assigned project
          </Link>
        </Button>
      ) : null}
      {can(viewer, "project.propose") ? (
        <Button asChild>
          <Link href="/projects/new">
            <Plus /> Propose a project
          </Link>
        </Button>
      ) : null}
    </>
  );
}

async function ProjectsContent({ searchParams }: { searchParams: Promise<SP> }) {
  const viewer = await requireViewer();
  const sp = await searchParams;
  const requested = oneOf(sp, "tab", LIST_TABS) ?? "active";
  // Reviewers only: everyone else sees their own proposals under "Yours" (docs/03 §5.6).
  const tab = requested === "proposals" && !can(viewer, "project.view_proposals") ? "active" : requested;
  const kind = oneOf(sp, "kind", PROJECT_KINDS);
  const tag = str(sp, "tag");
  const q = str(sp, "q");
  const [projects, counts, tags] = await Promise.all([
    listProjects(viewer, { tab, kind, tag, q }),
    getProjectTabCounts(viewer),
    listPopularProjectTags(viewer, 8),
  ]);
  const filtered = Boolean(kind || tag || q);
  const base = tab === "active" ? "/projects" : `/projects?tab=${tab}`;
  const clearHref = filtered ? base : null;
  const href = (key: string, value: string | null) => withParam("/projects", sp, key, value);

  return (
    <>
      <ProjectTabs active={tab} counts={counts} />
      <Suspense fallback={<div className="mb-3 h-11" />}>
        <SearchInput placeholder="Search projects, tags, tech" className="mb-3" />
      </Suspense>
      <FilterRow className="mb-4">
        {PROJECT_KINDS.map((k) => (
          <FilterChip key={k} href={href("kind", kind === k ? null : k)} active={kind === k}>
            {PROJECT_KIND_LABELS[k]}
          </FilterChip>
        ))}
        {tag && !tags.includes(tag) ? (
          <FilterChip href={href("tag", null)} active>
            {tag} ×
          </FilterChip>
        ) : null}
        {tags.map((t) => (
          <FilterChip key={t} href={href("tag", tag === t ? null : t)} active={tag === t}>
            {t}
          </FilterChip>
        ))}
      </FilterRow>
      <ResultCount count={projects.length} noun={["project", "projects"]} clearHref={clearHref} />

      {projects.length === 0 ? (
        <Empty tab={tab} filtered={filtered} canPropose={can(viewer, "project.propose")} />
      ) : tab === "roles" ? (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {projects.map((p) => (
            <OpenRolesGroup key={p.id} p={p} />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {projects.map((p) => (
            <ProjectCard key={p.id} p={p} showStatus={tab === "yours" || tab === "proposals"} />
          ))}
        </div>
      )}
    </>
  );
}

function Empty({ tab, filtered, canPropose }: { tab: ProjectTab; filtered: boolean; canPropose: boolean }) {
  if (filtered)
    return (
      <EmptyState
        icon={Rocket}
        title="Nothing matches that"
        body="Try a different tag, or clear the filters."
      />
    );
  const propose = canPropose ? (
    <Button asChild>
      <Link href="/projects/new">
        <Plus /> Propose a project
      </Link>
    </Button>
  ) : null;
  switch (tab) {
    case "roles":
      return (
        <EmptyState
          icon={UsersRound}
          title="Every team is full right now"
          body="Pitch your own idea, or check the collab board for people looking for teammates."
          action={propose}
        />
      );
    case "yours":
      return (
        <EmptyState
          icon={Rocket}
          title="You're not on a project yet"
          body="Ask to join one with open roles, or propose your own. Takes two minutes."
          action={propose}
        />
      );
    case "proposals":
      return (
        <EmptyState icon={Hourglass} title="Queue's empty" body="No proposals waiting for review. Nice." />
      );
    default:
      return (
        <EmptyState
          icon={Rocket}
          title="No active projects yet"
          body="Be the first. Pitch it, get it approved, recruit a team."
          action={propose}
        />
      );
  }
}
