"use client";
import { Circle, CircleCheck, CircleDashed, GraduationCap, PartyPopper } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardSection } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ProgressRing } from "@/components/ui/progress-ring";
import { firstName } from "@/lib/format";
import { countProgress, type ProgressStatus } from "@/lib/schemas/learning";
import { RESOURCE_TYPE_LABELS } from "@/lib/schemas/resources";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";
import { setLearningStatus } from "@/server/actions/learning";
import type { LearningEntry } from "@/server/data/learning";
import { dueLine } from "./status";
import { StatusMenu } from "./status-control";

function encouragement(percent: number, total: number): string {
  if (total === 0) return "";
  if (percent === 0) return "Fresh list. Start with the first one.";
  if (percent < 50) return "Good start. Keep it rolling.";
  if (percent < 100) return "More than halfway there.";
  return "All done. Nice work.";
}

/**
 * The learner's checklist (module 08): progress ring, one-tap "done", a status menu for "in
 * progress", and a short celebration when the last item is finished. Status changes are optimistic;
 * the server copy wins as soon as it comes back.
 */
export function MyLearningList({ entries, today }: { entries: LearningEntry[]; today: string }) {
  const [overrides, setOverrides] = useState<Record<string, ProgressStatus>>({});
  const [celebrate, setCelebrate] = useState(false);
  const { run } = useAction(setLearningStatus);
  const reduce = useReducedMotion();

  const items = entries.map((e) => ({ ...e, status: overrides[e.id] ?? e.status }));
  const progress = countProgress(items.map((e) => e.status));
  const allDone = progress.total > 0 && progress.completed === progress.total;

  function change(id: string, next: ProgressStatus) {
    setOverrides((o) => ({ ...o, [id]: next }));
    void run(
      { id, status: next },
      {
        onSuccess: (data) => {
          if (data.allDone) {
            setCelebrate(true);
            toast.success("That's everything on your list 🎉");
          }
        },
      },
    ).then(() =>
      setOverrides((o) => {
        const { [id]: _settled, ...rest } = o;
        return rest;
      }),
    );
  }

  if (entries.length === 0) {
    return (
      <EmptyState
        icon={GraduationCap}
        title="Nothing assigned to you yet"
        body="When a lead assigns you something to work through, it will show up here."
        action={
          <Button asChild variant="secondary">
            <Link href="/resources">Browse the library</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <AnimatePresence initial={false}>
        {allDone ? (
          <motion.div
            key="done"
            initial={celebrate && !reduce ? { opacity: 0, scale: 0.94, y: 8 } : false}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 20 }}
          >
            <Card className="border-success/30 bg-success-soft">
              <CardSection className="flex items-center gap-4">
                <motion.span
                  initial={celebrate && !reduce ? { rotate: -20, scale: 0.6 } : false}
                  animate={{ rotate: 0, scale: 1 }}
                  transition={{ type: "spring", stiffness: 300, damping: 12, delay: 0.1 }}
                  className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-surface text-success"
                >
                  <PartyPopper className="size-6" aria-hidden />
                </motion.span>
                <div>
                  <p className="font-display text-lg font-semibold">That&apos;s everything on your list</p>
                  <p className="text-sm text-fg-muted">
                    Ask your co-head what&apos;s next, or find something in the library.
                  </p>
                </div>
              </CardSection>
            </Card>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <Card>
        <CardSection className="flex items-center gap-4">
          <ProgressRing percent={progress.percent} size={64} />
          <div>
            <p className="tabular font-medium">
              {progress.completed} of {progress.total} done
            </p>
            <p className="text-sm text-fg-muted">{encouragement(progress.percent, progress.total)}</p>
          </div>
        </CardSection>
      </Card>

      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
        {items.map((e) => {
          const done = e.status === "completed";
          const meta = [
            e.resource ? RESOURCE_TYPE_LABELS[e.resource.type] : null,
            dueLine(e.dueDate, today, done),
            e.assignedBy ? `from ${firstName(e.assignedBy.name)}` : null,
          ].filter(Boolean);
          return (
            <motion.li layout={!reduce} key={e.id} className="flex min-h-16 items-center gap-3 px-4 py-3">
              <button
                type="button"
                onClick={() => change(e.id, done ? "not_started" : "completed")}
                aria-label={done ? `Mark "${e.title}" as not done` : `Mark "${e.title}" as done`}
                aria-pressed={done}
                className="-m-1.5 flex size-11 shrink-0 items-center justify-center rounded-full transition-transform active:scale-90"
              >
                {done ? (
                  <CircleCheck className="size-6 text-success" aria-hidden />
                ) : e.status === "in_progress" ? (
                  <CircleDashed className="size-6 text-info" aria-hidden />
                ) : (
                  <Circle className="size-6 text-fg-subtle" aria-hidden />
                )}
              </button>
              <div className="min-w-0 flex-1">
                {e.resource ? (
                  <Link
                    href={`/resources/${e.resource.id}`}
                    className={cn(
                      "line-clamp-2 text-sm font-medium hover:underline",
                      done && "text-fg-muted",
                    )}
                  >
                    {e.title}
                  </Link>
                ) : (
                  <p className={cn("line-clamp-2 text-sm font-medium", done && "text-fg-muted")}>{e.title}</p>
                )}
                {meta.length ? <p className="truncate text-xs text-fg-subtle">{meta.join(" · ")}</p> : null}
              </div>
              <StatusMenu value={e.status} label={e.title} onChange={(s) => change(e.id, s)} />
            </motion.li>
          );
        })}
      </ul>
    </div>
  );
}
