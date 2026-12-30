import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { CollabForm } from "@/features/collab/collab-form";
import { requireViewer } from "@/server/authz/viewer";
import { canViewCollabPostById, getEditableCollabPost } from "@/server/data/collab";
import { listPopularLabels } from "@/server/data/people";
import { listMyProjectOptions } from "@/server/data/projects";

export const metadata: Metadata = { title: "Edit collab post" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function EditCollabPage(props: PageProps<"/collab/[id]/edit">) {
  return (
    <div className="mx-auto max-w-2xl">
      <Suspense fallback={<DetailSkeleton />}>
        <EditCollab params={props.params} />
      </Suspense>
    </div>
  );
}

async function EditCollab({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const post = await getEditableCollabPost(viewer, id);
  if (!post) {
    if (!(await canViewCollabPostById(viewer, id))) notFound();
    return <NotForYou who="the person who posted it" />;
  }
  const [projectOptions, skillSuggestions] = await Promise.all([
    listMyProjectOptions(viewer),
    listPopularLabels(viewer, "skills", 30),
  ]);
  // Keep a linked project selectable even if the editor (council) isn't on it.
  const options =
    post.projectId && !projectOptions.some((p) => p.id === post.projectId)
      ? [...projectOptions, { id: post.projectId, title: "Current linked project" }]
      : projectOptions;
  return (
    <>
      <PageHeader title="Edit post" />
      <CollabForm
        initial={{
          postId: post.id,
          kind: post.kind,
          title: post.title,
          body: post.body,
          skills: post.skills,
          commitment: post.commitment,
          projectId: post.projectId,
          opportunity: post.opportunityId
            ? { id: post.opportunityId, title: post.opportunityTitle ?? "A linked opportunity" }
            : null,
        }}
        projectOptions={options}
        skillSuggestions={skillSuggestions}
      />
    </>
  );
}
