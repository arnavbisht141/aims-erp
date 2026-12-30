import { CalendarCheck, Link2 } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { PersonChip } from "@/components/shared/person-chip";
import { RichText } from "@/components/shared/rich-text";
import { StatusBadge } from "@/components/ui/status";
import { Comments } from "@/features/comments/comments";
import { formatDate, istDateString } from "@/lib/dates";
import type { Viewer } from "@/server/authz/access";
import type { TaskDetail as TaskDetailData } from "@/server/data/tasks";
import { TASK_CONTEXT_LABELS } from "./schema";
import { DueLabel, TASK_STATUS_DEFS } from "./status";
import { TaskEditActions, TaskStatusControl } from "./task-controls";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-4 py-2">
      <dt className="text-sm text-fg-subtle">{label}</dt>
      <dd className="min-w-0 text-right text-sm">{children}</dd>
    </div>
  );
}

/** Task detail, used in the sheet over /tasks and on /tasks/[id]. */
export function TaskDetail({ viewer, task }: { viewer: Viewer; task: TaskDetailData }) {
  const today = istDateString(new Date());
  return (
    <div className="flex flex-col gap-6">
      {task.canUpdateStatus ? (
        <TaskStatusControl taskId={task.id} status={task.status} />
      ) : (
        <StatusBadge status={TASK_STATUS_DEFS[task.status]} />
      )}

      <dl className="divide-y divide-border rounded-xl border border-border bg-surface px-4">
        <Row label="Assigned to">
          <PersonChip person={task.assignee} />
        </Row>
        {task.creator ? (
          <Row label="Created by">
            <PersonChip person={task.creator} subtle />
          </Row>
        ) : null}
        <Row label="Due">
          {task.dueDate ? (
            <DueLabel dueDate={task.dueDate} status={task.status} today={today} />
          ) : (
            <span className="text-fg-subtle">No due date</span>
          )}
        </Row>
        {task.context ? (
          <Row label={TASK_CONTEXT_LABELS[task.context.type]}>
            <Link
              href={task.context.href}
              className="inline-flex max-w-full items-center gap-1 font-medium text-accent-ink hover:underline"
            >
              <Link2 className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{task.context.label}</span>
            </Link>
          </Row>
        ) : null}
        {task.completedAt ? (
          <Row label="Finished">
            <span className="inline-flex items-center gap-1 text-success">
              <CalendarCheck className="size-3.5" aria-hidden />
              {formatDate(task.completedAt)}
            </span>
          </Row>
        ) : null}
      </dl>

      {task.description ? (
        <RichText text={task.description} className="text-sm" />
      ) : (
        <p className="text-sm text-fg-subtle">No description. The title says it all.</p>
      )}

      {task.canEdit ? <TaskEditActions taskId={task.id} /> : null}

      <Comments viewer={viewer} parentType="task" parentId={task.id} />
    </div>
  );
}
