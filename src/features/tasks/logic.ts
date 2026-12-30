import type { TaskStatus } from "./schema";

/**
 * Task ordering, ported from the prototype's `compareTasks` (docs/reference/prototype-nextjs/lib-selectors.ts):
 * in progress → to do → done; then by due date (no date last); then newest first.
 * The DAL orders the same way in SQL; the client uses this to re-sort after an optimistic status change.
 */
export const TASK_STATUS_ORDER: Record<TaskStatus, number> = { in_progress: 0, todo: 1, done: 2 };

type Sortable = { status: TaskStatus; dueDate: string | null; createdAt: Date | string };

export function compareTasks(a: Sortable, b: Sortable): number {
  if (a.status !== b.status) return TASK_STATUS_ORDER[a.status] - TASK_STATUS_ORDER[b.status];
  const aDue = a.dueDate ?? "9999";
  const bDue = b.dueDate ?? "9999";
  if (aDue !== bDue) return aDue.localeCompare(bDue);
  return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
}

/** Due dates are calendar dates (YYYY-MM-DD); `today` is the IST date string. */
export function isOverdue(t: { status: TaskStatus; dueDate: string | null }, today: string): boolean {
  return t.status !== "done" && t.dueDate !== null && t.dueDate < today;
}

export function countByStatus(tasks: readonly { status: TaskStatus }[]): Record<TaskStatus, number> {
  const counts: Record<TaskStatus, number> = { todo: 0, in_progress: 0, done: 0 };
  for (const t of tasks) counts[t.status] += 1;
  return counts;
}
