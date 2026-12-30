"use client";
import { Bookmark, Check, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";
import { reviewResource, setResourceBookmark, withdrawResource } from "@/server/actions/resources";

/** Optimistic "save to my list". */
export function BookmarkButton({ id, initial }: { id: string; initial: boolean }) {
  const [on, setOn] = useState(initial);
  const { run } = useAction(setResourceBookmark);
  return (
    <Button
      variant="secondary"
      aria-pressed={on}
      onClick={() => {
        const next = !on;
        setOn(next);
        void run({ id, bookmarked: next }, { success: next ? "Saved to your list." : undefined }).then(
          (res) => {
            if (!res.ok) setOn(!next);
          },
        );
      }}
    >
      <Bookmark className={cn(on && "fill-accent text-accent")} aria-hidden />
      {on ? "Saved" : "Save"}
    </Button>
  );
}

/** Publish in one tap; decline with an optional reason the submitter will see. */
export function ReviewActions({ id, title, compact }: { id: string; title: string; compact?: boolean }) {
  const [declineOpen, setDeclineOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { run, pending } = useAction(reviewResource);
  return (
    <>
      <div className={cn("flex gap-2", compact ? "" : "flex-col sm:flex-row")}>
        <Button
          size={compact ? "sm" : "md"}
          disabled={pending}
          onClick={() =>
            void run(
              { id, decision: "publish" },
              { success: "Published. Everyone in AIMS can now see this resource." },
            )
          }
        >
          <Check aria-hidden /> Publish
        </Button>
        <Button
          size={compact ? "sm" : "md"}
          variant="secondary"
          disabled={pending}
          onClick={() => setDeclineOpen(true)}
        >
          <X aria-hidden /> Decline
        </Button>
      </div>
      <Sheet
        open={declineOpen}
        onOpenChange={setDeclineOpen}
        title="Decline this suggestion?"
        description={title}
        footer={
          <Button
            variant="danger"
            className="w-full sm:w-auto"
            disabled={pending}
            onClick={() =>
              void run(
                { id, decision: "decline", reason: reason || undefined },
                { success: "Declined. We've let them know.", onSuccess: () => setDeclineOpen(false) },
              )
            }
          >
            {pending ? "Declining…" : "Decline"}
          </Button>
        }
      >
        <Field
          label="Why not?"
          htmlFor={`decline-${id}`}
          optional
          hint="They'll see this. Be kind, be specific."
        >
          <Textarea
            id={`decline-${id}`}
            value={reason}
            maxLength={300}
            placeholder="We already have a better intro to this topic."
            onChange={(e) => setReason(e.target.value)}
          />
        </Field>
      </Sheet>
    </>
  );
}

/** The submitter takes back a suggestion that hasn't been reviewed yet. Asks first: it's a delete. */
export function WithdrawButton({ id }: { id: string }) {
  const [confirm, setConfirm] = useState(false);
  const { run, pending } = useAction(withdrawResource);
  return confirm ? (
    <Button
      variant="danger"
      disabled={pending}
      onClick={() =>
        void run({ id }, { success: "Suggestion withdrawn.", redirectTo: "/resources?status=mine" })
      }
      onBlur={() => setConfirm(false)}
    >
      {pending ? "Withdrawing…" : "Tap again to withdraw"}
    </Button>
  ) : (
    <Button variant="ghost" onClick={() => setConfirm(true)}>
      Withdraw
    </Button>
  );
}
