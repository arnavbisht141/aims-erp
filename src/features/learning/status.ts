import { Circle, CircleCheck, CircleDashed } from "lucide-react";
import type { StatusDef } from "@/components/ui/status";
import { PROGRESS_LABELS, type ProgressStatus } from "@/lib/schemas/learning";

/** Status = icon + text + colour (docs/08 §9). */
export const PROGRESS_DEFS: Record<ProgressStatus, StatusDef> = {
  not_started: { label: PROGRESS_LABELS.not_started, tone: "neutral", icon: Circle },
  in_progress: { label: PROGRESS_LABELS.in_progress, tone: "info", icon: CircleDashed },
  completed: { label: PROGRESS_LABELS.completed, tone: "success", icon: CircleCheck },
};

/** Due-date line for a YYYY-MM-DD IST date. Supportive, never alarmist (module 08). */
export function dueLine(dueDate: string | null, todayIst: string, done: boolean): string | null {
  if (!dueDate) return null;
  const [y, m, d] = dueDate.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = todayIst.split("-").map(Number) as [number, number, number];
  const diff = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86_400_000);
  const label = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(
    Date.UTC(y, m - 1, d),
  );
  if (done) return `Due ${label}`;
  if (diff === 0) return "Due today";
  if (diff === 1) return "Due tomorrow";
  if (diff > 1 && diff <= 6) return `Due in ${diff} days`;
  if (diff < 0) return `Was due ${label}`;
  return `Due ${label}`;
}
