"use client";
import { Link2, MessageCircle } from "lucide-react";
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { firstName } from "@/lib/format";
import { cn } from "@/lib/utils";
import { updateTaskStatus } from "@/server/actions/tasks";
import type { TaskListItem } from "@/server/data/tasks";
import { compareTasks } from "./logic";
import type { TaskStatus } from "./schema";
import { DueLabel, TASK_STATUS_DEFS } from "./status";
import { TaskCheck } from "./task-check";

/** Toggle a task's status with an optimistic update, a toast, and Undo. Shared by the list and the sheet. */
export function useTaskStatus() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function change(
    taskId: string,
    next: TaskStatus,
    previous: TaskStatus,
    optimistic: (status: TaskStatus) => void,
  ) {
    startTransition(async () => {
      optimistic(next);
      const res = await updateTaskStatus({ taskId, status: next });
      if (!res.ok) {
        if (res.error.code === "unauthenticated") router.push("/sign-in");
        else toast.error(res.error.message);
        return;
      }
      if (next === "done") {
        toast.success("Task marked as done.", {
          action: { label: "Undo", onClick: () => change(taskId, previous, next, optimistic) },
        });
      } else if (next === "in_progress") {
        toast.success("Task moved to in progress.");
      }
    });
  }
  return { change, pending };
}

/**
 * Task rows: tap the circle to finish (optimistic, re-sorted with compareTasks and a layout
 * animation), tap the row to open the detail sheet. URL-driven: the sheet is `?task=<id>`.
 */
export function TaskList({
  tasks,
  today,
  hrefBase,
  viewerId,
  hideContext = false,
}: {
  tasks: TaskListItem[];
  today: string;
  /** The current list URL without `task`, e.g. "/tasks?scope=created": rows open the sheet. Omit to link to task pages. */
  hrefBase?: string;
  viewerId: string;
  /** On a context's own page (an event), the link back to it is noise. */
  hideContext?: boolean;
}) {
  const reduce = useReducedMotion();
  const [items, setOptimistic] = useOptimistic(tasks, (state, u: { id: string; status: TaskStatus }) =>
    state.map((t) => (t.id === u.id ? { ...t, status: u.status } : t)).sort(compareTasks),
  );
  const { change } = useTaskStatus();
  const hrefFor = (id: string) =>
    hrefBase ? `${hrefBase}${hrefBase.includes("?") ? "&" : "?"}task=${id}` : `/tasks/${id}`;

  return (
    <LayoutGroup>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
        {items.map((t) => {
          const done = t.status === "done";
          const showAssignee = t.assignee.id !== viewerId;
          return (
            <motion.li
              key={t.id}
              layout={reduce ? false : "position"}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="flex items-start gap-3 bg-surface px-4 py-3"
            >
              <span className="pt-0.5">
                {t.canUpdateStatus ? (
                  <TaskCheck
                    status={t.status}
                    title={t.title}
                    onToggle={() =>
                      change(t.id, done ? "todo" : "done", t.status, (status) =>
                        setOptimistic({ id: t.id, status }),
                      )
                    }
                  />
                ) : (
                  <StatusIcon status={t.status} />
                )}
              </span>
              <Link
                href={hrefFor(t.id)}
                scroll={hrefBase ? false : undefined}
                className="-my-3 flex min-h-16 min-w-0 flex-1 flex-col justify-center gap-1 py-3"
              >
                <span
                  className={cn(
                    "text-sm font-medium text-fg transition-colors",
                    done && "text-fg-subtle line-through decoration-fg-subtle/60",
                  )}
                >
                  {t.title}
                </span>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-subtle">
                  <DueLabel dueDate={t.dueDate} status={t.status} today={today} />
                  {t.status === "in_progress" ? (
                    <span className="font-medium text-info">In progress</span>
                  ) : null}
                  {showAssignee ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Avatar name={t.assignee.name} src={t.assignee.avatarUrl} size="xs" />
                      {firstName(t.assignee.name)}
                    </span>
                  ) : null}
                  {t.context && !hideContext ? (
                    <span className="inline-flex max-w-48 items-center gap-1 truncate">
                      <Link2 className="size-3.5 shrink-0" aria-hidden />
                      <span className="truncate">{t.context.label}</span>
                    </span>
                  ) : null}
                  {t.commentCount > 0 ? (
                    <span
                      className="tabular inline-flex items-center gap-1"
                      aria-label={`${t.commentCount} comments`}
                    >
                      <MessageCircle className="size-3.5" aria-hidden />
                      {t.commentCount}
                    </span>
                  ) : null}
                </span>
              </Link>
            </motion.li>
          );
        })}
      </ul>
    </LayoutGroup>
  );
}

function StatusIcon({ status }: { status: TaskStatus }) {
  const def = TASK_STATUS_DEFS[status];
  const Icon = def.icon;
  return (
    <span className="-m-2.5 flex size-11 items-center justify-center" title={def.label}>
      <Icon
        className={cn(
          "size-6",
          status === "done" ? "text-success" : status === "in_progress" ? "text-info" : "text-border-strong",
        )}
        aria-label={def.label}
      />
    </span>
  );
}
