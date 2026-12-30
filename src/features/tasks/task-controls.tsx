"use client";
import { Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { useAction } from "@/lib/use-action";
import { deleteTask } from "@/server/actions/tasks";
import { ConfirmButton } from "./confirm-button";
import { TASK_STATUSES, TASK_STATUS_LABELS, type TaskStatus } from "./schema";
import { useTaskStatus } from "./task-list";

/** To do · In progress · Done, optimistic (docs/modules/06: "a status control" in the detail sheet). */
export function TaskStatusControl({ taskId, status }: { taskId: string; status: TaskStatus }) {
  const [value, setValue] = useOptimistic(status);
  const { change } = useTaskStatus();
  return (
    <Segmented<TaskStatus>
      label="Task status"
      value={value}
      className="w-full sm:w-auto"
      options={TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS_LABELS[s] }))}
      onValueChange={(next) => {
        if (next !== value) change(taskId, next, value, setValue);
      }}
    />
  );
}

export function TaskEditActions({
  taskId,
  afterDelete = "/tasks",
}: {
  taskId: string;
  afterDelete?: string;
}) {
  const router = useRouter();
  const del = useAction(deleteTask);
  return (
    <div className="flex flex-wrap gap-2">
      <Button asChild variant="secondary">
        <Link href={`/tasks/${taskId}/edit`}>
          <Pencil /> Edit
        </Link>
      </Button>
      <ConfirmButton
        title="Delete this task?"
        body="It's gone for everyone, comments included. This can't be undone."
        pending={del.pending}
        onConfirm={async () => {
          const res = await del.run({ taskId }, { success: "Task deleted." });
          if (res.ok) router.replace(afterDelete, { scroll: false });
          return res.ok;
        }}
      >
        <Trash2 /> Delete
      </ConfirmButton>
    </div>
  );
}

/** The detail sheet over the list: open while `?task=<id>` is in the URL; closing drops the param. */
export function TaskSheet({
  open,
  title,
  closeHref,
  children,
}: {
  open: boolean;
  title: string;
  closeHref: string;
  children: ReactNode;
}) {
  const router = useRouter();
  return (
    <Sheet
      open={open}
      title={title}
      onOpenChange={(next) => {
        if (!next) router.replace(closeHref, { scroll: false });
      }}
    >
      {children}
    </Sheet>
  );
}
