"use server";
import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { firstName } from "@/lib/format";
import {
  commentPlainText,
  deleteCommentSchema,
  editCommentSchema,
  parseMentions,
  postCommentSchema,
  type CommentParentType,
} from "@/features/comments/schema";
import { assertCan, type Viewer } from "@/server/authz/access";
import { canDeleteComment, canEditComment } from "@/server/authz/policies";
import type { Tx } from "@/server/db";
import { comments, members, mentions } from "@/server/db/schema";
import { canViewEntity, entityLink, viewersForMembers } from "@/server/data/comments";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { audit } from "@/server/services/audit";
import { notify } from "@/server/services/notify";
import { action, type ActionContext } from "./_action";

/**
 * Comments (docs/modules/06). Every write re-checks that the viewer can see the parent, so a
 * comment can never be posted on (or reveal) something hidden from them. @mentions are parsed from
 * the stored body on the server; a mentioned person is notified only if they can see the thread.
 */

function excerpt(text: string, max = 140): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

async function recordMentions(
  tx: Tx,
  ctx: Pick<ActionContext, "viewer" | "now" | "afterCommit">,
  comment: { id: string; parentType: CommentParentType; parentId: string; body: string },
  memberIds: string[],
): Promise<string[]> {
  if (memberIds.length === 0) return [];
  const found = await tx
    .select({ id: members.id, name: members.name })
    .from(members)
    .where(and(inArray(members.id, memberIds), ne(members.status, "inactive")));
  if (found.length === 0) return [];
  await tx
    .insert(mentions)
    .values(found.map((m) => ({ commentId: comment.id, memberId: m.id })))
    .onConflictDoNothing();

  const others = found.filter((m) => m.id !== ctx.viewer.memberId);
  const viewers = await viewersForMembers(
    tx,
    others.map((m) => m.id),
    ctx.now,
  );
  const canSee: string[] = [];
  const skipped: string[] = [];
  for (const m of others) {
    const v = viewers.find((x) => x.memberId === m.id);
    if (v && (await canViewEntity(v, comment.parentType, comment.parentId, tx))) canSee.push(m.id);
    else skipped.push(firstName(m.name));
  }
  if (canSee.length) {
    const link = await entityLink(comment.parentType, comment.parentId, tx);
    await notify(
      tx,
      {
        recipients: canSee,
        type: "comment.mention",
        title: link
          ? `${firstName(ctx.viewer.name)} mentioned you on “${excerpt(link.label, 60)}”`
          : `${firstName(ctx.viewer.name)} mentioned you`,
        body: excerpt(commentPlainText(comment.body)),
        link: link?.href ?? null,
        actorId: ctx.viewer.memberId,
        entity: { type: comment.parentType, id: comment.parentId },
      },
      ctx.afterCommit,
    );
  }
  return skipped;
}

export const postComment = action(postCommentSchema, async (input, { viewer, tx, now, afterCommit }) => {
  assertCan(viewer, "comment.post", "You can't comment here.");
  if (!(await canViewEntity(viewer, input.parentType, input.parentId, tx))) throw new NotFoundError();
  const [c] = await tx
    .insert(comments)
    .values({
      parentType: input.parentType,
      parentId: input.parentId,
      authorId: viewer.memberId,
      body: input.body,
    })
    .returning({ id: comments.id });
  if (!c) throw new Error("comment insert failed");
  const skippedMentions = await recordMentions(
    tx,
    { viewer, now, afterCommit },
    { id: c.id, ...input },
    parseMentions(input.body),
  );
  return { id: c.id, skippedMentions };
});

async function loadComment(tx: Tx, viewer: Viewer, commentId: string) {
  const [c] = await tx
    .select()
    .from(comments)
    .where(and(eq(comments.id, commentId), isNull(comments.deletedAt)))
    .limit(1);
  if (!c || !(await canViewEntity(viewer, c.parentType, c.parentId, tx)))
    throw new NotFoundError("That comment is gone.");
  return c;
}

export const editComment = action(editCommentSchema, async (input, { viewer, tx, now, afterCommit }) => {
  const c = await loadComment(tx, viewer, input.commentId);
  if (!canEditComment(viewer, c)) throw new ForbiddenError("You can only edit your own comments.");
  if (c.body === input.body) return { id: c.id, skippedMentions: [] as string[] };
  await tx.update(comments).set({ body: input.body, editedAt: now }).where(eq(comments.id, c.id));
  // Only people newly mentioned by the edit get a notification.
  const before = new Set(parseMentions(c.body));
  const added = parseMentions(input.body).filter((id) => !before.has(id));
  const skippedMentions = await recordMentions(
    tx,
    { viewer, now, afterCommit },
    { id: c.id, parentType: c.parentType, parentId: c.parentId, body: input.body },
    added,
  );
  return { id: c.id, skippedMentions };
});

export const deleteComment = action(deleteCommentSchema, async (input, { viewer, tx, now }) => {
  const c = await loadComment(tx, viewer, input.commentId);
  if (!canDeleteComment(viewer, c)) throw new ForbiddenError("You can only delete your own comments.");
  await tx.update(comments).set({ deletedAt: now, deletedBy: viewer.memberId }).where(eq(comments.id, c.id));
  // Moderation (deleting someone else's comment) is audited (docs/modules/06).
  if (c.authorId !== viewer.memberId) {
    await audit(tx, viewer.memberId, "comment.moderate_delete", "comment", c.id, {
      before: { authorId: c.authorId, parentType: c.parentType, parentId: c.parentId, body: c.body },
    });
  }
  return { id: c.id };
});
