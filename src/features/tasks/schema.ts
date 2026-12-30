import { z } from "zod";
import { optionalDateString, optionalText, requiredText } from "@/lib/validation";

/** Client-safe task schemas and labels (docs/modules/06; copy carried over from the prototype). */
export const TASK_STATUSES = ["todo", "in_progress", "done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "To do",
  in_progress: "In progress",
  done: "Done",
};

export const TASK_CONTEXT_TYPES = ["project", "meet", "event", "content_item", "poll", "resource"] as const;
export type TaskContextType = (typeof TASK_CONTEXT_TYPES)[number];

export const TASK_CONTEXT_LABELS: Record<TaskContextType, string> = {
  project: "Project",
  meet: "Meet",
  event: "Event",
  content_item: "Content",
  poll: "Poll",
  resource: "Resource",
};

export const taskContextSchema = z.object({ type: z.enum(TASK_CONTEXT_TYPES), id: z.uuid() });
export type TaskContextRef = z.infer<typeof taskContextSchema>;

const taskFields = {
  title: requiredText("Enter a task title.", 160),
  description: optionalText(4000),
  assigneeId: z.uuid("Choose who the task is for."),
  dueDate: optionalDateString,
  context: taskContextSchema
    .nullable()
    .optional()
    .transform((v) => v ?? null),
};

export const createTaskSchema = z.object(taskFields);
export const updateTaskSchema = z.object({ taskId: z.uuid(), ...taskFields });
export const taskStatusSchema = z.object({ taskId: z.uuid(), status: z.enum(TASK_STATUSES) });
export const deleteTaskSchema = z.object({ taskId: z.uuid() });

/** `?context=event:<uuid>` → a context ref (used to prefill /tasks/new from an event page). */
export function parseContextParam(value: string | undefined): TaskContextRef | null {
  if (!value) return null;
  const [type, id] = value.split(":");
  const parsed = taskContextSchema.safeParse({ type, id });
  return parsed.success ? parsed.data : null;
}
