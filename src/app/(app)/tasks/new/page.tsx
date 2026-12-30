import type { Metadata } from "next";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { TaskForm } from "@/features/tasks/task-form";
import { parseContextParam } from "@/features/tasks/schema";
import { str, type SP } from "@/lib/search-params";
import { requireViewer } from "@/server/authz/viewer";
import { describeContext, getTaskFormOptions } from "@/server/data/tasks";

export const metadata: Metadata = { title: "New task" };

export default function NewTaskPage(props: PageProps<"/tasks/new">) {
  return (
    <>
      <PageHeader
        title="Assign a task"
        description="Keep it small and specific. The assignee gets a notification."
      />
      <Suspense fallback={<DetailSkeleton />}>
        <Content searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function Content({ searchParams }: { searchParams: Promise<SP> }) {
  const viewer = await requireViewer();
  const sp = await searchParams;
  const options = await getTaskFormOptions(viewer);
  if (!options) return <NotForYou who="co-heads, council and project leads" />;
  const context = await describeContext(viewer, parseContextParam(str(sp, "context")));
  const assignee = str(sp, "assignee");
  return (
    <TaskForm
      options={options}
      viewerId={viewer.memberId}
      prefill={{
        context,
        assigneeId: assignee && options.members.some((m) => m.id === assignee) ? assignee : undefined,
      }}
    />
  );
}
