"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import type { TaskStatus } from "./schema";

/**
 * The round "mark done" control. Finishing a task draws the tick with a short spring: a small,
 * tasteful celebration (docs/modules/06), instant under prefers-reduced-motion.
 * The visible circle is 24px; the tap target is 44px.
 */
export function TaskCheck({
  status,
  onToggle,
  disabled,
  title,
}: {
  status: TaskStatus;
  onToggle: () => void;
  disabled?: boolean;
  title: string;
}) {
  const reduce = useReducedMotion();
  const done = status === "done";
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={done ? `Mark “${title}” as not done` : `Mark “${title}” as done`}
      onClick={onToggle}
      disabled={disabled}
      className="group -m-2.5 flex size-11 shrink-0 items-center justify-center rounded-full disabled:opacity-50"
    >
      <motion.span
        animate={done && !reduce ? { scale: [1, 1.18, 1] } : { scale: 1 }}
        transition={{ duration: 0.3, ease: "easeOut" }}
        className={cn(
          "relative flex size-6 items-center justify-center rounded-full border-2 transition-colors duration-150",
          done
            ? "border-success bg-success text-white dark:text-black"
            : status === "in_progress"
              ? "border-info"
              : "border-border-strong group-hover:border-fg-subtle",
        )}
      >
        {status === "in_progress" ? <span className="size-2.5 rounded-full bg-info" aria-hidden /> : null}
        <AnimatePresence initial={false}>
          {done ? (
            <motion.svg
              key="tick"
              viewBox="0 0 24 24"
              className="size-4"
              fill="none"
              stroke="currentColor"
              strokeWidth={3.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <motion.path
                d="M5 12.5l4.5 4.5L19 7.5"
                initial={reduce ? false : { pathLength: 0 }}
                animate={{ pathLength: 1 }}
                exit={{ opacity: 0 }}
                transition={{ type: "spring", stiffness: 380, damping: 26 }}
              />
            </motion.svg>
          ) : null}
        </AnimatePresence>
      </motion.span>
    </button>
  );
}
