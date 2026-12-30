"use client";
import { Heart, Pencil, RefreshCw, Rocket, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { useAction } from "@/lib/use-action";
import {
  deleteCollabPost,
  expressInterest,
  renewCollabPost,
  setCollabStatus,
  withdrawInterest,
} from "@/server/actions/collab";

/** "I'm interested" with an optional note; once in, edit the note or back out. */
export function InterestButton({
  postId,
  interested,
  note,
  authorFirstName,
}: {
  postId: string;
  interested: boolean;
  note: string | null;
  authorFirstName: string;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(note ?? "");
  const express = useAction(expressInterest);
  const withdraw = useAction(withdrawInterest);
  return (
    <>
      {interested ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <span className="inline-flex items-center gap-2 text-sm font-medium text-accent-ink">
            <Heart className="size-4" aria-hidden /> You’re interested. {authorFirstName} has your details.
          </span>
          <span className="flex gap-2 sm:ml-auto">
            <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
              Edit note
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={withdraw.pending}
              onClick={() => void withdraw.run({ postId }, { success: "Okay, you're off the list." })}
            >
              Back out
            </Button>
          </span>
        </div>
      ) : (
        <Button className="w-full sm:w-auto" onClick={() => setOpen(true)}>
          <Heart /> I’m interested
        </Button>
      )}
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={interested ? "Your note" : `Tell ${authorFirstName} you're in`}
        description={`${authorFirstName} sees your profile and gets in touch by email or WhatsApp. There's no chat in here.`}
        footer={
          <Button
            className="w-full"
            disabled={express.pending}
            onClick={() =>
              void express.run(
                { postId, note: draft || undefined },
                {
                  success: interested ? "Note updated." : `Sent. ${authorFirstName} will reach out.`,
                  onSuccess: () => setOpen(false),
                },
              )
            }
          >
            {express.pending ? "Sending…" : interested ? "Save note" : "Send"}
          </Button>
        }
      >
        <Field label="Add a note" htmlFor="interest-note" optional error={express.errorFor("note")}>
          <Textarea
            id="interest-note"
            value={draft}
            maxLength={400}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Built two Next.js apps, free most evenings."
          />
        </Field>
      </Sheet>
    </>
  );
}

/** Author tools: edit, close/reopen, renew the 30-day window, delete (confirmed: it can't be undone), convert. */
export function AuthorActions({
  postId,
  isOpen,
  closed,
  expiringSoon,
  canPropose,
}: {
  postId: string;
  isOpen: boolean;
  closed: boolean;
  expiringSoon: boolean;
  canPropose: boolean;
}) {
  const status = useAction(setCollabStatus);
  const renew = useAction(renewCollabPost);
  const remove = useAction(deleteCollabPost);
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="flex flex-wrap gap-2">
      {canPropose ? (
        <Button asChild className="flex-1 sm:flex-none">
          <Link href={`/projects/new?fromCollab=${postId}`}>
            <Rocket /> Turn into a project
          </Link>
        </Button>
      ) : null}
      <Button asChild variant="secondary">
        <Link href={`/collab/${postId}/edit`}>
          <Pencil /> Edit
        </Link>
      </Button>
      {!isOpen || expiringSoon ? (
        <Button
          variant="secondary"
          disabled={renew.pending}
          onClick={() => void renew.run({ postId }, { success: "Renewed for another 30 days." })}
        >
          <RefreshCw /> {closed ? "Reopen for 30 days" : "Renew"}
        </Button>
      ) : null}
      {isOpen ? (
        <Button
          variant="ghost"
          disabled={status.pending}
          onClick={() =>
            void status.run({ postId, status: "closed" }, { success: "Closed. Found your people?" })
          }
        >
          <X /> Close
        </Button>
      ) : null}
      <Button variant="ghost" aria-label="Delete post" onClick={() => setConfirming(true)}>
        <Trash2 />
      </Button>
      <Sheet
        open={confirming}
        onOpenChange={setConfirming}
        title="Delete this post?"
        description="It disappears for everyone, along with the list of interested people. Closing keeps it around instead."
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              disabled={remove.pending}
              onClick={() =>
                void remove.run(
                  { postId },
                  { success: "Post deleted.", onSuccess: () => setConfirming(false), redirectTo: "/collab" },
                )
              }
            >
              Delete
            </Button>
          </div>
        }
      >
        <span className="sr-only">Confirm deletion</span>
      </Sheet>
    </div>
  );
}
