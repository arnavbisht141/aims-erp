import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { TaskDetail } from "@/features/tasks/task-detail";
import { requireViewer } from "@/server/authz/viewer";
import { getTask } from "@/server/data/tasks";

export const metadata: Metadata = { title: "Task" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Deep-link target (notifications, mentions). The list opens the same detail in a sheet. */
export default function TaskPage(props: PageProps<"/tasks/[id]">) {
  return (
    <div className="mx-auto max-w-2xl">
      <Link
        href="/tasks"
        className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm text-fg-muted hover:text-fg"
      >
        <ArrowLeft className="size-4" aria-hidden /> All tasks
      </Link>
      <Suspense fallback={<DetailSkeleton />}>
        <Content params={props.params} />
      </Suspense>
    </div>
  );
}

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const task = await getTask(viewer, id);
  if (!task) notFound();
  return (
    <article>
      <h1 className="mb-6 font-display text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
        {task.title}
      </h1>
      <TaskDetail viewer={viewer} task={task} />
    </article>
  );
}
