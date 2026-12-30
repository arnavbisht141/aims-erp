"use client";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";
import { addMilestone, deleteMilestone, toggleMilestone } from "@/server/actions/projects";

type Milestone = { id: string; title: string; dueLabel: string | null; overdue: boolean; done: boolean };

/** A short checklist that keeps the project honest. The team ticks; leads can delete. */
export function MilestoneList({
  projectId,
  milestones,
  canEdit,
  canDelete,
}: {
  projectId: string;
  milestones: Milestone[];
  canEdit: boolean;
  canDelete: boolean;
}) {
  const toggle = useAction(toggleMilestone);
  const remove = useAction(deleteMilestone);
  const add = useAction(addMilestone);
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  // Optimistic ticks: flip immediately, the server confirms (or the toast explains and it flips back).
  const [optimistic, setOptimistic] = useState<Record<string, boolean>>({});

  return (
    <div className="flex flex-col gap-3">
      {milestones.length ? (
        <ul className="flex flex-col">
          {milestones.map((m) => {
            const done = optimistic[m.id] ?? m.done;
            return (
              <li key={m.id} className="group flex min-h-11 items-center gap-3">
                <Checkbox
                  id={`ms-${m.id}`}
                  checked={done}
                  disabled={!canEdit}
                  aria-label={`Mark “${m.title}” ${done ? "not done" : "done"}`}
                  onCheckedChange={(v) => {
                    const next = v === true;
                    setOptimistic((o) => ({ ...o, [m.id]: next }));
                    void toggle.run({ projectId, milestoneId: m.id, done: next }).then((res) => {
                      if (!res.ok) setOptimistic((o) => ({ ...o, [m.id]: !next }));
                    });
                  }}
                />
                <label
                  htmlFor={`ms-${m.id}`}
                  className={cn("min-w-0 flex-1 text-sm", done && "text-fg-subtle line-through")}
                >
                  {m.title}
                </label>
                {m.dueLabel ? (
                  <span
                    className={cn(
                      "tabular shrink-0 text-xs",
                      m.overdue && !done ? "font-medium text-warning" : "text-fg-subtle",
                    )}
                  >
                    {m.dueLabel}
                  </span>
                ) : null}
                {canDelete ? (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Delete “${m.title}”`}
                    disabled={remove.pending}
                    onClick={() => void remove.run({ projectId, milestoneId: m.id })}
                    className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                  >
                    <Trash2 />
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-fg-subtle">
          {canEdit ? "No milestones yet. Add the next thing you're shipping." : "No milestones yet."}
        </p>
      )}
      {canEdit ? (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void add.run(
              { projectId, title, dueDate: dueDate || undefined },
              {
                onSuccess: () => {
                  setTitle("");
                  setDueDate("");
                },
              },
            );
          }}
        >
          <Input
            aria-label="New milestone"
            value={title}
            maxLength={120}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Next milestone"
            className="min-w-0 flex-[2_1_10rem]"
          />
          <Input
            aria-label="Due date"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="flex-[1_1_8rem]"
          />
          <Button
            type="submit"
            variant="secondary"
            size="icon"
            aria-label="Add milestone"
            disabled={add.pending || !title.trim()}
          >
            <Plus />
          </Button>
        </form>
      ) : null}
    </div>
  );
}
