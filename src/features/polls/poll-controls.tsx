"use client";
import { Gavel, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { ConfirmButton } from "@/features/tasks/confirm-button";
import { useAction } from "@/lib/use-action";
import { closePoll, deletePoll } from "@/server/actions/polls";

/** Close the poll with an outcome (the decision record), or edit the outcome afterwards. */
export function ClosePollButton({
  pollId,
  closed,
  outcome,
}: {
  pollId: string;
  closed: boolean;
  outcome: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(outcome ?? "");
  const { run, pending, errorFor } = useAction(closePoll);
  return (
    <>
      <Button variant={closed ? "secondary" : "primary"} onClick={() => setOpen(true)}>
        <Gavel /> {closed ? (outcome ? "Edit outcome" : "Add outcome") : "Close poll"}
      </Button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={closed ? "Decision record" : "Close this poll?"}
        description={
          closed
            ? "What was decided, for anyone who looks later."
            : "Voting stops and everyone who voted gets the results."
        }
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={pending}
              onClick={() =>
                void run(
                  { pollId, outcome: text || undefined },
                  {
                    success: closed ? "Outcome saved." : "Poll closed. Voters got the results.",
                    onSuccess: () => setOpen(false),
                  },
                )
              }
            >
              {pending ? "Saving…" : closed ? "Save outcome" : "Close poll"}
            </Button>
          </div>
        }
      >
        <Field
          label="Outcome"
          htmlFor="poll-outcome"
          optional
          error={errorFor("outcome")}
          hint="e.g. “Going with Saturday, workshop on 14 Feb.”"
        >
          <Textarea
            id="poll-outcome"
            value={text}
            maxLength={1000}
            onChange={(e) => setText(e.target.value)}
            autoFocus
          />
        </Field>
      </Sheet>
    </>
  );
}

export function DeletePollButton({ pollId }: { pollId: string }) {
  const router = useRouter();
  const { run, pending } = useAction(deletePoll);
  return (
    <ConfirmButton
      title="Delete this poll?"
      body="Votes, results and comments go with it. This can't be undone."
      pending={pending}
      onConfirm={async () => {
        const res = await run({ pollId }, { success: "Poll deleted." });
        if (res.ok) router.replace("/polls");
        return res.ok;
      }}
    >
      <Trash2 /> Delete
    </ConfirmButton>
  );
}
