import type { Metadata } from "next";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { CollabForm } from "@/features/collab/collab-form";
import { COLLAB_KINDS } from "@/features/projects/logic";
import { oneOf, str, type SP } from "@/lib/search-params";
import { can } from "@/server/authz/access";
import { requireViewer } from "@/server/authz/viewer";
import { getCollabPrefill } from "@/server/data/collab";
import { listPopularLabels } from "@/server/data/people";
import { listMyProjectOptions } from "@/server/data/projects";

export const metadata: Metadata = { title: "Post on the collab board" };

/**
 * Accepts ?kind=, ?title=, ?opportunity=<id> and ?project=<id or slug>, so "Find teammates" on a
 * hackathon (docs/modules/04, D-021) lands here ready to post.
 */
export default function NewCollabPage(props: PageProps<"/collab/new">) {
  return (
    <div className="mx-auto max-w-2xl">
      <Suspense fallback={<DetailSkeleton />}>
        <NewCollab searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function NewCollab({ searchParams }: { searchParams: Promise<SP> }) {
  const viewer = await requireViewer();
  if (!can(viewer, "collab.post")) return <NotForYou who="AIMS members" />;
  const sp = await searchParams;
  const [prefill, projectOptions, skillSuggestions] = await Promise.all([
    getCollabPrefill(viewer, { opportunity: str(sp, "opportunity"), project: str(sp, "project") }),
    listMyProjectOptions(viewer),
    listPopularLabels(viewer, "skills", 30),
  ]);
  const kind =
    oneOf(sp, "kind", COLLAB_KINDS) ??
    (prefill.opportunity ? "hackathon_team" : prefill.project ? "teammates_for_project" : undefined);
  const title =
    str(sp, "title")?.slice(0, 120) ??
    (prefill.opportunity ? `Team for ${prefill.opportunity.title}` : undefined);

  return (
    <>
      <PageHeader
        title="Post on the collab board"
        description="Say who you need. People who opted in with matching skills will see it first."
      />
      <CollabForm
        initial={{ kind, title, projectId: prefill.project?.id ?? null, opportunity: prefill.opportunity }}
        projectOptions={projectOptions}
        skillSuggestions={skillSuggestions}
      />
    </>
  );
}
