"use client";
import { Ellipsis, MessageCircle, Pencil, Trash2 } from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dropdown, DropdownContent, DropdownItem, DropdownTrigger } from "@/components/ui/dropdown";
import { Sheet } from "@/components/ui/sheet";
import { timeAgo } from "@/lib/dates";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";
import { deleteComment, editComment, postComment } from "@/server/actions/comments";
import type { CommentView } from "@/server/data/comments";
import { CommentBody } from "./comment-body";
import { Composer, type MentionOption } from "./composer";
import { bodyFromDraft, draftFromBody, type Draft } from "./draft";
import type { CommentParentType } from "./schema";

const EMPTY: Draft = { text: "", mentions: {} };

function skippedToast(names: string[]) {
  if (names.length === 0) return;
  const who =
    names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  toast(`${who} can't see this, so they weren't notified.`);
}

/**
 * The client half of a comment thread: list, composer, inline edit and delete. New comments show
 * immediately (useOptimistic) and the server re-render replaces them with the saved version.
 */
export function CommentThread({
  parentType,
  parentId,
  comments,
  canPost,
  mentionOptions,
  now,
  viewer,
}: {
  parentType: CommentParentType;
  parentId: string;
  comments: CommentView[];
  canPost: boolean;
  mentionOptions: MentionOption[];
  now: string;
  viewer: { id: string; name: string; avatarUrl: string | null; honorable: boolean };
}) {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [optimistic, addOptimistic] = useOptimistic(comments, (state, c: CommentView) => [...state, c]);
  const [posting, startPosting] = useTransition();

  function submit() {
    const body = bodyFromDraft(draft).trim();
    if (!body) {
      toast.error("Write a comment before posting.");
      return;
    }
    const before = draft;
    startPosting(async () => {
      addOptimistic({
        id: `pending-${Date.now()}`,
        body,
        author: viewer,
        createdAt: new Date(),
        editedAt: null,
        isOwn: true,
        canEdit: false,
        canDelete: false,
      });
      setDraft(EMPTY);
      const res = await postComment({ parentType, parentId, body });
      if (res.ok) skippedToast(res.data.skippedMentions);
      else {
        setDraft(before);
        toast.error(res.error.fieldErrors?.body?.[0] ?? res.error.message);
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {optimistic.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-fg-subtle">
          <MessageCircle className="size-4" aria-hidden />
          No comments yet. Start the conversation.
        </p>
      ) : (
        <ol className="flex flex-col gap-4">
          {optimistic.map((c) => (
            <CommentItem key={c.id} comment={c} now={now} mentionOptions={mentionOptions} />
          ))}
        </ol>
      )}
      {canPost ? (
        <div className="flex gap-3">
          <Avatar
            name={viewer.name}
            src={viewer.avatarUrl}
            size="sm"
            honorable={viewer.honorable}
            className="mt-1 hidden sm:inline-flex"
          />
          <div className="min-w-0 flex-1">
            <Composer
              draft={draft}
              onDraftChange={setDraft}
              onSubmit={submit}
              pending={posting}
              mentionOptions={mentionOptions}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function CommentItem({
  comment: c,
  now,
  mentionOptions,
}: {
  comment: CommentView;
  now: string;
  mentionOptions: MentionOption[];
}) {
  const [editing, setEditing] = useState<Draft | null>(null);
  const [confirming, setConfirming] = useState(false);
  const edit = useAction(editComment);
  const del = useAction(deleteComment);
  const pending = c.id.startsWith("pending-");

  return (
    <li className={cn("flex gap-3", pending && "opacity-60")}>
      <Avatar
        name={c.author?.name ?? "Former member"}
        src={c.author?.avatarUrl}
        size="sm"
        honorable={c.author?.honorable}
        className="mt-0.5"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 text-sm">
            <span className="font-medium text-fg">{c.author?.name ?? "Former member"}</span>
            <span className="ml-2 text-fg-subtle">
              {pending ? "Posting…" : timeAgo(c.createdAt, now)}
              {c.editedAt ? " · edited" : ""}
            </span>
          </p>
          {(c.canEdit || c.canDelete) && !editing ? (
            <Dropdown>
              <DropdownTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Comment options" className="-mt-2.5 -mr-3">
                  <Ellipsis />
                </Button>
              </DropdownTrigger>
              <DropdownContent>
                {c.canEdit ? (
                  <DropdownItem icon={<Pencil />} onSelect={() => setEditing(draftFromBody(c.body))}>
                    Edit
                  </DropdownItem>
                ) : null}
                {c.canDelete ? (
                  <DropdownItem danger icon={<Trash2 />} onSelect={() => setConfirming(true)}>
                    {c.isOwn ? "Delete" : "Delete (moderate)"}
                  </DropdownItem>
                ) : null}
              </DropdownContent>
            </Dropdown>
          ) : null}
        </div>
        {editing ? (
          <div className="mt-2">
            <Composer
              draft={editing}
              onDraftChange={setEditing}
              mentionOptions={mentionOptions}
              pending={edit.pending}
              submitLabel="Save"
              label="Edit comment"
              autoFocus
              onCancel={() => setEditing(null)}
              onSubmit={() =>
                void edit.run(
                  { commentId: c.id, body: bodyFromDraft(editing) },
                  {
                    onSuccess: (d) => {
                      setEditing(null);
                      skippedToast(d.skippedMentions);
                    },
                  },
                )
              }
            />
          </div>
        ) : (
          <CommentBody body={c.body} className="mt-0.5" />
        )}
      </div>
      <Sheet
        open={confirming}
        onOpenChange={setConfirming}
        title="Delete this comment?"
        description={
          c.isOwn ? "It disappears for everyone." : "It disappears for everyone, and the deletion is logged."
        }
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              disabled={del.pending}
              onClick={() =>
                void del.run(
                  { commentId: c.id },
                  { success: "Comment deleted.", onSuccess: () => setConfirming(false) },
                )
              }
            >
              {del.pending ? "Deleting…" : "Delete"}
            </Button>
          </div>
        }
      >
        {null}
      </Sheet>
    </li>
  );
}
