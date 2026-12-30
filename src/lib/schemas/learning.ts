import { z } from "zod";
import { optionalDateString, requiredText } from "@/lib/validation";

/**
 * Learning progress (docs/modules/08). A person's list = assigned resources + standalone items.
 * Never conflate a resource's publication status with someone's progress on it.
 */
export const PROGRESS_STATUSES = ["not_started", "in_progress", "completed"] as const;
export type ProgressStatus = (typeof PROGRESS_STATUSES)[number];

export const PROGRESS_LABELS: Record<ProgressStatus, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  completed: "Done",
};

export type ProgressCounts = {
  total: number;
  not_started: number;
  in_progress: number;
  completed: number;
  /** Whole-number completion percentage; 0 when nothing is assigned. */
  percent: number;
};

/** Completion % = completed ÷ total, rounded; 0 when nothing is assigned (prototype `countProgress`). */
export function countProgress(statuses: readonly ProgressStatus[]): ProgressCounts {
  const counts: ProgressCounts = {
    total: statuses.length,
    not_started: 0,
    in_progress: 0,
    completed: 0,
    percent: 0,
  };
  for (const s of statuses) counts[s] += 1;
  counts.percent = counts.total === 0 ? 0 : Math.round((counts.completed / counts.total) * 100);
  return counts;
}

/** No learning activity for this long, with something unfinished, counts as "stale". */
export const STALE_AFTER_DAYS = 14;

export const learningStatusSchema = z.object({ id: z.uuid(), status: z.enum(PROGRESS_STATUSES) });

export const addLearningItemSchema = z.object({
  memberId: z.uuid(),
  title: requiredText("Enter what they should work on.", 160),
  dueDate: optionalDateString,
});

export const updateLearningItemSchema = z.object({
  id: z.uuid(),
  title: requiredText("Enter what they should work on.", 160),
  dueDate: optionalDateString,
});

export const learningItemIdSchema = z.object({ id: z.uuid() });
