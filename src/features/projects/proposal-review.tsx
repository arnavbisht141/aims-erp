"use client";
import { Check, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { useAction } from "@/lib/use-action";
import { decideProposal } from "@/server/actions/projects";

/** Council's approve / reject (with a reason) on a pending proposal [D-016]. */
export function ProposalReview({
  projectId,
  proposerName,
}: {
  projectId: string;
  proposerName: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { run, pending, errorFor } = useAction(decideProposal);
  const who = proposerName ?? "The proposer";
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <Button
        disabled={pending}
        onClick={() =>
          void run(
            { projectId, decision: "approve" },
            { success: `Approved. ${who} just got the good news.` },
          )
        }
        className="w-full sm:w-auto"
      >
        <Check /> Approve
      </Button>
      <Button
        variant="secondary"
        disabled={pending}
        onClick={() => setOpen(true)}
        className="w-full sm:w-auto"
      >
        <X /> Reject
      </Button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="Reject this proposal"
        description={`${who} will see your reason. Be kind and specific so the next pitch lands.`}
        footer={
          <Button
            variant="danger"
            className="w-full"
            disabled={pending}
            onClick={() =>
              void run(
                { projectId, decision: "reject", reason },
                { success: "Rejected. They'll see your reason.", onSuccess: () => setOpen(false) },
              )
            }
          >
            {pending ? "Sending…" : "Reject with this reason"}
          </Button>
        }
      >
        <Field label="Reason" htmlFor="reject-reason" error={errorFor("reason")}>
          <Textarea
            id="reject-reason"
            value={reason}
            maxLength={500}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Love the idea, but it overlaps with the drone project. Want to join them instead?"
          />
        </Field>
      </Sheet>
    </div>
  );
}
