import { CalendarClock, Circle, CircleCheck, CircleDot } from "lucide-react";
import type { StatusDef } from "@/components/ui/status";
import { formatShortDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { isOverdue } from "./logic";
import type { TaskStatus } from "./schema";

/** Status = icon + text + colour (docs/08 §9). */
export const TASK_STATUS_DEFS: Record<TaskStatus, StatusDef> = {
  todo: { label: "To do", tone: "neutral", icon: Circle },
  in_progress: { label: "In progress", tone: "info", icon: CircleDot },
  done: { label: "Done", tone: "success", icon: CircleCheck },
};

/** "Due 5 Jan", "Due today", "Overdue · 3 Jan". Due dates are IST calendar dates. */
export function DueLabel({
  dueDate,
  status,
  today,
  className,
}: {
  dueDate: string | null;
  status: TaskStatus;
  today: string;
  className?: string;
}) {
  if (!dueDate) return null;
  const overdue = isOverdue({ status, dueDate }, today);
  const isToday = dueDate === today && status !== "done";
  const label = isToday
    ? "Due today"
    : overdue
      ? `Overdue · ${formatShortDate(dueDate)}`
      : `Due ${formatShortDate(dueDate)}`;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap",
        overdue && "font-medium text-danger",
        isToday && "font-medium text-warning",
        className,
      )}
    >
      <CalendarClock className="size-3.5 shrink-0" aria-hidden />
      {label}
    </span>
  );
}
