"use client";
import { Check, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PersonChip } from "@/components/shared/person-chip";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { useAction } from "@/lib/use-action";
import { reviewExcuse } from "@/server/actions/attendance";
import type { PendingExcuse } from "@/server/data/attendance";
import { EXCUSE_CATEGORY_LABELS } from "./schemas";

/** One pending reason: read it (if allowed), optionally add a note, accept or reject. The member hears back. */
export function ExcuseReviewCard({
  excuse,
  submittedLabel,
}: {
  excuse: PendingExcuse;
  submittedLabel: string;
}) {
  const [note, setNote] = useState("");
  const { run, pending } = useAction(reviewExcuse);
  const decide = (decision: "accepted" | "rejected") =>
    void run(
      { recordId: excuse.recordId, decision, note },
      {
        success:
          decision === "accepted"
            ? `Accepted. ${excuse.member.name} has been told.`
            : `Rejected. ${excuse.member.name} has been told.`,
      },
    );
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PersonChip person={excuse.member} />
        <span className="text-sm text-fg-subtle">{submittedLabel}</span>
      </div>
      <p className="text-sm text-fg-muted">
        Missed{" "}
        <Link href={`/meets/${excuse.meetId}`} className="font-medium text-fg hover:underline">
          {excuse.meetTitle}
        </Link>
      </p>
      {excuse.reason !== null ? (
        <div className="flex flex-col gap-2 rounded-lg bg-surface-sunken p-3">
          {excuse.category ? (
            <Chip tone="outline" className="self-start">
              {EXCUSE_CATEGORY_LABELS[excuse.category as keyof typeof EXCUSE_CATEGORY_LABELS] ??
                excuse.category}
            </Chip>
          ) : null}
          <p className="text-sm whitespace-pre-wrap">{excuse.reason}</p>
        </div>
      ) : (
        <p className="rounded-lg bg-surface-sunken p-3 text-sm text-fg-subtle">
          Reason text is visible to council and attendance managers only.
        </p>
      )}
      <Input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Note for them (optional)"
        aria-label={`Note for ${excuse.member.name}`}
        maxLength={300}
      />
      <div className="flex gap-2">
        <Button
          variant="secondary"
          className="flex-1 sm:flex-none"
          disabled={pending}
          onClick={() => decide("accepted")}
        >
          <Check /> Accept
        </Button>
        <Button
          variant="secondary"
          className="flex-1 sm:flex-none"
          disabled={pending}
          onClick={() => decide("rejected")}
        >
          <X /> Reject
        </Button>
      </div>
    </li>
  );
}
