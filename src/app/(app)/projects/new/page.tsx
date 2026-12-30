import type { Metadata } from "next";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { PROJECT_KINDS } from "@/features/projects/logic";
import { ProjectForm } from "@/features/projects/project-form";
import { bool, str, type SP } from "@/lib/search-params";
import { can } from "@/server/authz/access";
import { requireViewer } from "@/server/authz/viewer";
import { getProposalPrefillFromCollab } from "@/server/data/collab";
import { listMemberOptions, listPopularLabels } from "@/server/data/people";
import { listPopularProjectTags } from "@/server/data/projects";

export const metadata: Metadata = { title: "Propose a project" };

export default function NewProjectPage(props: PageProps<"/projects/new">) {
  return (
    <div className="mx-auto max-w-2xl">
      <Suspense fallback={<DetailSkeleton />}>
        <NewProject searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function NewProject({ searchParams }: { searchParams: Promise<SP> }) {
  const viewer = await requireViewer();
  const sp = await searchParams;
  const [tagSuggestions, skillSuggestions] = await Promise.all([
    listPopularProjectTags(viewer, 20),
    listPopularLabels(viewer, "skills", 30),
  ]);

  if (bool(sp, "assigned")) {
    if (!can(viewer, "project.create_assigned")) return <NotForYou who="the council" />;
    const memberOptions = await listMemberOptions(viewer);
    return (
      <>
        <PageHeader
          title="New assigned project"
          description="Create it as active with a team. Use this for work the society hands out."
        />
        <ProjectForm
          mode={{ kind: "assigned", memberOptions: memberOptions.map((m) => ({ id: m.id, name: m.name })) }}
          initial={{ kind: "assigned" }}
          kindOptions={[...PROJECT_KINDS]}
          tagSuggestions={tagSuggestions}
          skillSuggestions={skillSuggestions}
        />
      </>
    );
  }

  if (!can(viewer, "project.propose")) return <NotForYou who="AIMS members" />;
  const fromCollab = str(sp, "fromCollab");
  const prefill = fromCollab ? await getProposalPrefillFromCollab(viewer, fromCollab) : null;
  return (
    <>
      <PageHeader
        title="Propose a project"
        description={
          prefill
            ? "We've filled in what we could from your collab post. Add a one-liner and send it."
            : "Pitch it in a couple of minutes. The council takes a look, then you recruit."
        }
      />
      <ProjectForm
        mode={{ kind: "propose", fromCollabId: prefill?.fromCollabId }}
        initial={
          prefill
            ? {
                title: prefill.title,
                descriptionMd: prefill.descriptionMd,
                tags: prefill.tags,
                roles: prefill.roles,
              }
            : {}
        }
        kindOptions={["independent", "research"]}
        tagSuggestions={tagSuggestions}
        skillSuggestions={skillSuggestions}
      />
    </>
  );
}
