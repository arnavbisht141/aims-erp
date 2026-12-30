import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { PROJECT_KINDS, type ProjectKind } from "@/features/projects/logic";
import { ProjectForm } from "@/features/projects/project-form";
import { can } from "@/server/authz/access";
import { requireViewer } from "@/server/authz/viewer";
import { listPopularLabels } from "@/server/data/people";
import { canViewProjectBySlug, getEditableProject, listPopularProjectTags } from "@/server/data/projects";

export const metadata: Metadata = { title: "Edit project" };

export default function EditProjectPage(props: PageProps<"/projects/[slug]/edit">) {
  return (
    <div className="mx-auto max-w-2xl">
      <Suspense fallback={<DetailSkeleton />}>
        <EditProject params={props.params} />
      </Suspense>
    </div>
  );
}

async function EditProject({ params }: { params: Promise<{ slug: string }> }) {
  const viewer = await requireViewer();
  const slug = decodeURIComponent((await params).slug);
  const project = await getEditableProject(viewer, slug);
  if (!project) {
    if (!(await canViewProjectBySlug(viewer, slug))) notFound();
    return <NotForYou who="the project's leads and the council" />;
  }
  const [tagSuggestions, skillSuggestions] = await Promise.all([
    listPopularProjectTags(viewer, 20),
    listPopularLabels(viewer, "skills", 30),
  ]);
  // Only the council moves projects in or out of "assigned".
  const kindOptions: ProjectKind[] = can(viewer, "project.create_assigned")
    ? [...PROJECT_KINDS]
    : project.kind === "assigned"
      ? ["assigned"]
      : ["independent", "research"];
  return (
    <>
      <PageHeader title="Edit project" description={project.title} />
      <ProjectForm
        mode={{ kind: "edit", projectId: project.id, slug: project.slug }}
        initial={{
          title: project.title,
          tagline: project.tagline,
          descriptionMd: project.descriptionMd,
          kind: project.kind,
          tags: project.tags,
          links: project.links.map((l) => ({ kind: l.kind, url: l.url, label: l.label ?? "" })),
        }}
        kindOptions={kindOptions}
        tagSuggestions={tagSuggestions}
        skillSuggestions={skillSuggestions}
      />
    </>
  );
}
