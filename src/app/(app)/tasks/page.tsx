import { ListChecks, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FilterChip, FilterRow, withParam } from "@/components/shared/filter-link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { ListSkeleton } from "@/components/ui/skeleton";
import { LinkTabs } from "@/components/ui/tabs";
import { TaskDetail } from "@/features/tasks/task-detail";
import { TaskSheet } from "@/features/tasks/task-controls";
import { TaskList } from "@/features/tasks/task-list";
import { TASK_STATUSES, TASK_STATUS_LABELS } from "@/features/tasks/schema";
import { istDateString } from "@/lib/dates";
import { oneOf, str, type SP } from "@/lib/search-params";
import { requireViewer } from "@/server/authz/viewer";
import { canCreateTasks, getTask, listTasks, type TaskScope } from "@/server/data/tasks";

export const metadata: Metadata = { title: "Tasks" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DESCRIPTION = "Who's doing what by when. Tap the circle when it's done.";

export default function TasksPage(props: PageProps<"/tasks">) {
  return (
    <>
      <Suspense fallback={<PageHeader title="Tasks" description={DESCRIPTION} />}>
        <Header />
      </Suspense>
      <Suspense fallback={<ListSkeleton rows={6} />}>
        <Content searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function Header() {
  const viewer = await requireViewer();
  const canCreate = await canCreateTasks(viewer);
  return (
    <PageHeader
      title="Tasks"
      description={DESCRIPTION}
      actions={
        canCreate ? (
          <Button asChild>
            <Link href="/tasks/new">
              <Plus /> New task
            </Link>
          </Button>
        ) : null
      }
    />
  );
}

const EMPTY: Record<TaskScope, { title: string; body: string }> = {
  assigned: { title: "Nothing on your plate", body: "No tasks assigned to you. Enjoy it while it lasts." },
  created: {
    title: "You haven't assigned anything",
    body: "Tasks you hand out show up here, so you can see how they're going.",
  },
  all: { title: "No tasks yet", body: "When people start assigning work, it all shows up here." },
};

async function Content({ searchParams }: { searchParams: Promise<SP> }) {
  const viewer = await requireViewer();
  const sp = await searchParams;
  const requested = oneOf(sp, "scope", ["assigned", "created", "all"] as const);
  const status = oneOf(sp, "status", TASK_STATUSES);
  const taskId = str(sp, "task");
  const [data, selected] = await Promise.all([
    listTasks(viewer, { scope: requested, status }),
    taskId && UUID.test(taskId) ? getTask(viewer, taskId) : Promise.resolve(null),
  ]);
  const listSp = { ...sp, task: undefined };
  const base = withParam("/tasks", listSp, "task", null);
  const total = data.counts.todo + data.counts.in_progress + data.counts.done;

  const tabs = [
    {
      href: withParam("/tasks", { ...listSp, status: undefined }, "scope", null),
      label: "Assigned to me",
      active: data.scope === "assigned",
    },
    {
      href: withParam("/tasks", { ...listSp, status: undefined }, "scope", "created"),
      label: "Created by me",
      active: data.scope === "created",
    },
    ...(data.canViewAll
      ? [
          {
            href: withParam("/tasks", { ...listSp, status: undefined }, "scope", "all"),
            label: "All",
            active: data.scope === "all",
          },
        ]
      : []),
  ];

  return (
    <>
      <LinkTabs label="Task lists" items={tabs} />
      <FilterRow className="mb-4">
        <FilterChip href={withParam("/tasks", listSp, "status", null)} active={!status}>
          Everything <span className="tabular opacity-70">{total}</span>
        </FilterChip>
        {TASK_STATUSES.map((s) => (
          <FilterChip
            key={s}
            href={withParam("/tasks", listSp, "status", status === s ? null : s)}
            active={status === s}
          >
            {TASK_STATUS_LABELS[s]} <span className="tabular opacity-70">{data.counts[s]}</span>
          </FilterChip>
        ))}
      </FilterRow>

      {data.tasks.length === 0 ? (
        status ? (
          <EmptyState
            icon={ListChecks}
            title={`Nothing ${TASK_STATUS_LABELS[status].toLowerCase()}`}
            body="Try another status."
            action={
              <Button asChild variant="secondary">
                <Link href={withParam("/tasks", listSp, "status", null)}>Show everything</Link>
              </Button>
            }
          />
        ) : (
          <EmptyState icon={ListChecks} title={EMPTY[data.scope].title} body={EMPTY[data.scope].body} />
        )
      ) : (
        <>
          <TaskList
            tasks={data.tasks}
            today={istDateString(new Date())}
            hrefBase={base}
            viewerId={viewer.memberId}
          />
          {data.truncated ? (
            <p className="mt-3 text-sm text-fg-subtle">
              Showing the first {data.tasks.length}. Filter by status to see the rest.
            </p>
          ) : null}
        </>
      )}

      <TaskSheet open={!!selected} title={selected?.title ?? "Task"} closeHref={base}>
        {selected ? <TaskDetail viewer={viewer} task={selected} /> : null}
      </TaskSheet>
    </>
  );
}
