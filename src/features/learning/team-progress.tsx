"use client";
import { HandHelping, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ProgressRing } from "@/components/ui/progress-ring";
import { Sheet } from "@/components/ui/sheet";
import { StatusBadge } from "@/components/ui/status";
import { timeAgo } from "@/lib/dates";
import { firstName } from "@/lib/format";
import type { ProgressStatus } from "@/lib/schemas/learning";
import { RESOURCE_TYPE_LABELS } from "@/lib/schemas/resources";
import { useAction } from "@/lib/use-action";
import { addLearningItem, removeLearningItem, setLearningStatus } from "@/server/actions/learning";
import type { LearnerRow } from "@/server/data/learning";
import { dueLine, PROGRESS_DEFS } from "./status";
import { StatusMenu } from "./status-control";

/**
 * The core/council "1st-year progress" list (module 08). Supportive, not surveillance: people who
 * might need a hand get a gentle line, never a red "behind" label. Tap a person for the detail sheet.
 */
export function TeamProgress({
  rows,
  canManage,
  today,
  now,
}: {
  rows: LearnerRow[];
  canManage: boolean;
  today: string;
  now: Date;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = rows.find((r) => r.member.id === openId) ?? null;

  return (
    <>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
        {rows.map((r) => (
          <li key={r.member.id}>
            <button
              type="button"
              onClick={() => setOpenId(r.member.id)}
              className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-sunken"
            >
              <Avatar name={r.member.name} src={r.member.avatarUrl} />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-sm font-medium">{r.member.name}</span>
                <span className="truncate text-sm text-fg-subtle">
                  {r.progress.total === 0
                    ? "Nothing assigned yet"
                    : `${r.progress.completed} of ${r.progress.total} done${r.lastActivity ? ` · active ${timeAgo(r.lastActivity, now)}` : ""}`}
                </span>
                {r.needsNudge ? (
                  <span className="flex items-center gap-1 text-xs font-medium text-warning">
                    <HandHelping className="size-3.5" aria-hidden /> {firstName(r.member.name)} might need a
                    hand
                  </span>
                ) : null}
              </span>
              <ProgressRing percent={r.progress.percent} size={44} />
            </button>
          </li>
        ))}
      </ul>
      <LearnerSheet learner={open} onClose={() => setOpenId(null)} canManage={canManage} today={today} />
    </>
  );
}

function LearnerSheet({
  learner,
  onClose,
  canManage,
  today,
}: {
  learner: LearnerRow | null;
  onClose: () => void;
  canManage: boolean;
  today: string;
}) {
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  const status = useAction(setLearningStatus);
  const add = useAction(addLearningItem);
  const remove = useAction(removeLearningItem);

  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(null), 3000);
    return () => clearTimeout(t);
  }, [confirming]);

  if (!learner) return null;
  const name = firstName(learner.member.name);

  return (
    <Sheet
      open
      onOpenChange={(o) => {
        if (!o) {
          setTitle("");
          setDue("");
          onClose();
        }
      }}
      title={learner.member.name}
      description={
        learner.progress.total === 0
          ? "Nothing on their list yet."
          : `${learner.progress.completed} of ${learner.progress.total} done · ${learner.progress.percent}%`
      }
    >
      <div className="flex flex-col gap-6">
        {learner.entries.length ? (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {learner.entries.map((e) => {
              const meta = [
                e.resource ? RESOURCE_TYPE_LABELS[e.resource.type] : "Item",
                dueLine(e.dueDate, today, e.status === "completed"),
              ].filter(Boolean);
              return (
                <li key={e.id} className="flex min-h-14 items-center gap-3 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    {e.resource ? (
                      <Link
                        href={`/resources/${e.resource.id}`}
                        className="line-clamp-2 text-sm font-medium hover:underline"
                      >
                        {e.title}
                      </Link>
                    ) : (
                      <p className="line-clamp-2 text-sm font-medium">{e.title}</p>
                    )}
                    <p className="truncate text-xs text-fg-subtle">{meta.join(" · ")}</p>
                  </div>
                  {canManage ? (
                    <>
                      <StatusMenu
                        value={e.status}
                        label={e.title}
                        disabled={status.pending}
                        onChange={(s: ProgressStatus) => void status.run({ id: e.id, status: s })}
                      />
                      {confirming === e.id ? (
                        <Button
                          variant="danger"
                          size="sm"
                          disabled={remove.pending}
                          onClick={() =>
                            void remove.run(
                              { id: e.id },
                              { success: "Removed from their list.", onSuccess: () => setConfirming(null) },
                            )
                          }
                        >
                          Remove
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Remove "${e.title}"`}
                          onClick={() => setConfirming(e.id)}
                        >
                          <Trash2 />
                        </Button>
                      )}
                    </>
                  ) : (
                    <StatusBadge status={PROGRESS_DEFS[e.status]} />
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-fg-muted">
            {canManage
              ? `Give ${name} something to start with below, or assign a resource from the library.`
              : `${name} has nothing assigned yet.`}
          </p>
        )}

        {canManage ? (
          <form
            className="flex flex-col gap-3 rounded-xl border border-dashed border-border-strong p-4"
            onSubmit={(ev) => {
              ev.preventDefault();
              void add.run(
                { memberId: learner.member.id, title, dueDate: due || undefined },
                {
                  success: `Added. ${name} will see it on their list.`,
                  onSuccess: () => {
                    setTitle("");
                    setDue("");
                  },
                },
              );
            }}
          >
            <p className="text-sm font-medium">Add something to {name}&apos;s list</p>
            <Field label="What to work on" htmlFor="li-title" error={add.errorFor("title")}>
              <Input
                id="li-title"
                value={title}
                maxLength={160}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Finish Andrew Ng week 3"
              />
            </Field>
            <Field label="Due" htmlFor="li-due" optional error={add.errorFor("dueDate")}>
              <Input
                id="li-due"
                type="date"
                min={today}
                value={due}
                onChange={(e) => setDue(e.target.value)}
              />
            </Field>
            <Button type="submit" variant="secondary" disabled={add.pending || !title.trim()}>
              <Plus /> {add.pending ? "Adding…" : "Add to their list"}
            </Button>
          </form>
        ) : null}
      </div>
    </Sheet>
  );
}
