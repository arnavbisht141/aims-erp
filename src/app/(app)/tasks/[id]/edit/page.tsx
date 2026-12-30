import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { TaskForm } from "@/features/tasks/task-form";
import { requireViewer } from "@/server/authz/viewer";
import { describeContext, getTaskForEdit, getTaskFormOptions } from "@/server/data/tasks";

export const metadata: Metadata = { title: "Edit task" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function EditTaskPage(props: PageProps<"/tasks/[id]/edit">) {
  return (
    <>
      <PageHeader title="Edit task" />
      <Suspense fallback={<DetailSkeleton />}>
        <Content params={props.params} />
      </Suspense>
    </>
  );
}

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const data = await getTaskForEdit(viewer, id);
  if (!data) notFound();
  if (!data.canEdit)
    return (
      <NotForYou title="Only the creator can edit this" who="the person who created this task and council" />
    );
  const options = await getTaskFormOptions(viewer, { forEdit: true });
  if (!options || (!options.canCreateAny && options.leadProjects.length === 0)) {
    return <NotForYou title="You can't reassign tasks right now" who="co-heads, council and project leads" />;
  }
  const link = await describeContext(viewer, data.task.context);
  // Keep a link the editor can't open, rather than silently dropping it on save.
  const context =
    link ??
    (data.task.context ? { ...data.task.context, label: "Something you can't open", href: "#" } : null);
  return <TaskForm options={options} task={data.task} prefill={{ context }} viewerId={viewer.memberId} />;
}
