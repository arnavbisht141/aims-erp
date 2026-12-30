"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";
import { submitExcuse } from "@/server/actions/attendance";
import { EXCUSE_CATEGORIES, EXCUSE_CATEGORY_LABELS } from "./schemas";

type Category = (typeof EXCUSE_CATEGORIES)[number];

/** "Missed it? Tell us why. Takes 10 seconds." Only the member writes this; reviewers see it by permission. */
export function ExcuseForm({
  recordId,
  resubmit,
  compact,
}: {
  recordId: string;
  resubmit?: boolean;
  compact?: boolean;
}) {
  const [reason, setReason] = useState("");
  const [category, setCategory] = useState<Category | null>(null);
  const [open, setOpen] = useState(!compact);
  const { run, pending, errorFor } = useAction(submitExcuse);
  if (!open) {
    return (
      <Button variant="soft" size="sm" onClick={() => setOpen(true)}>
        {resubmit ? "Send a new reason" : "Tell us why"}
      </Button>
    );
  }
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          { recordId, reason, category },
          { success: "Sent. You'll hear back once it's reviewed.", onSuccess: () => setReason("") },
        );
      }}
    >
      <div role="group" aria-label="Category (optional)" className="flex flex-wrap gap-2">
        {EXCUSE_CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={category === c}
            onClick={() => setCategory(category === c ? null : c)}
            className={cn(
              "inline-flex h-9 items-center rounded-full border px-3 text-sm font-medium transition-colors",
              category === c
                ? "border-accent bg-accent-soft text-accent-ink"
                : "border-border bg-surface text-fg-muted hover:border-border-strong",
            )}
          >
            {EXCUSE_CATEGORY_LABELS[c]}
          </button>
        ))}
      </div>
      <Field
        label="What happened?"
        htmlFor={`ex-${recordId}`}
        error={errorFor("reason")}
        hint="Only you, council and attendance managers can read this."
      >
        <Textarea
          id={`ex-${recordId}`}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
          rows={3}
          placeholder="Had a lab viva that ran late."
        />
      </Field>
      <Button type="submit" disabled={pending || !reason.trim()} className="self-start">
        {pending ? "Sending…" : "Send reason"}
      </Button>
    </form>
  );
}
