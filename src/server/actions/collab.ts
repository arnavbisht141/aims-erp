"use server";
import { and, eq, isNull } from "drizzle-orm";
import {
  collabPostIdSchema,
  expressInterestSchema,
  saveCollabPostSchema,
  setCollabStatusSchema,
} from "@/features/collab/schemas";
import { collabExpiry, isCollabOpen } from "@/features/projects/logic";
import { assertCan, can } from "@/server/authz/access";
import { canEditCollabPost } from "@/server/authz/policies";
import { isOpportunityVisible } from "@/server/data/opportunities";
import type { Tx } from "@/server/db";
import { collabInterests, collabPosts, opportunities, projectMembers } from "@/server/db/schema";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { notify } from "@/server/services/notify";
import { action } from "./_action";

/**
 * Collab board mutations (docs/modules/03 §2). Anyone can post [Proposed, consistent with D-022];
 * posts expire 30 days after posting or renewing. "I'm interested" notifies the author once.
 */

async function loadPost(tx: Tx, postId: string) {
  const [p] = await tx.select().from(collabPosts).where(eq(collabPosts.id, postId)).limit(1);
  if (!p) throw new NotFoundError("That post doesn't exist any more.");
  return p;
}

export const saveCollabPost = action(saveCollabPostSchema, async (input, { viewer, tx, now }) => {
  assertCan(viewer, "collab.post", "Posting on the collab board isn't open to you yet.");
  const existing = input.postId ? await loadPost(tx, input.postId) : null;
  if (existing && !canEditCollabPost(viewer, existing))
    throw new ForbiddenError("You can only edit your own posts.");

  // A linked project must be one you're on (unless you're council); keeping an existing link is fine.
  const projectId = input.projectId ?? null;
  if (projectId && projectId !== existing?.projectId && !can(viewer, "project.manage_any")) {
    const [onTeam] = await tx
      .select({ id: projectMembers.id })
      .from(projectMembers)
      .where(
        and(
          eq(projectMembers.projectId, projectId),
          eq(projectMembers.memberId, viewer.memberId),
          isNull(projectMembers.leftAt),
        ),
      )
      .limit(1);
    if (!onTeam)
      throw new ValidationError("Pick one of your own projects.", {
        projectId: ["Pick one of your own projects."],
      });
  }
  const opportunityId = input.opportunityId ?? null;
  if (opportunityId && opportunityId !== existing?.opportunityId) {
    const [o] = await tx
      .select({ hiddenAt: opportunities.hiddenAt, postedBy: opportunities.postedBy })
      .from(opportunities)
      .where(eq(opportunities.id, opportunityId))
      .limit(1);
    if (!o || !isOpportunityVisible(viewer, o))
      throw new ValidationError("That opportunity isn't available.", {
        opportunityId: ["That opportunity isn't available."],
      });
  }

  const fields = {
    kind: input.kind,
    title: input.title,
    body: input.body,
    skills: input.skills,
    commitment: input.commitment,
    projectId,
    opportunityId,
  };
  if (existing) {
    await tx.update(collabPosts).set(fields).where(eq(collabPosts.id, existing.id));
    return { postId: existing.id };
  }
  const [post] = await tx
    .insert(collabPosts)
    .values({ ...fields, authorId: viewer.memberId, status: "open", expiresAt: collabExpiry(now) })
    .returning({ id: collabPosts.id });
  return { postId: post!.id };
});

/** Close, or reopen (which also restarts the 30-day clock if it had run out). */
export const setCollabStatus = action(setCollabStatusSchema, async (input, { viewer, tx, now }) => {
  const post = await loadPost(tx, input.postId);
  if (!canEditCollabPost(viewer, post)) throw new ForbiddenError("You can only change your own posts.");
  const reopenExpired = input.status === "open" && post.expiresAt.getTime() <= now.getTime();
  await tx
    .update(collabPosts)
    .set({ status: input.status, ...(reopenExpired ? { expiresAt: collabExpiry(now) } : {}) })
    .where(eq(collabPosts.id, post.id));
  return { status: input.status };
});

export const renewCollabPost = action(collabPostIdSchema, async (input, { viewer, tx, now }) => {
  const post = await loadPost(tx, input.postId);
  if (!canEditCollabPost(viewer, post)) throw new ForbiddenError("You can only renew your own posts.");
  const expiresAt = collabExpiry(now);
  await tx.update(collabPosts).set({ status: "open", expiresAt }).where(eq(collabPosts.id, post.id));
  return { expiresAt };
});

export const deleteCollabPost = action(collabPostIdSchema, async (input, { viewer, tx }) => {
  const post = await loadPost(tx, input.postId);
  if (!canEditCollabPost(viewer, post)) throw new ForbiddenError("You can only delete your own posts.");
  await tx.delete(collabPosts).where(eq(collabPosts.id, post.id));
  return { postId: post.id };
});

/** "I'm interested" with an optional note. Notifies the author the first time; later taps edit the note. */
export const expressInterest = action(
  expressInterestSchema,
  async (input, { viewer, tx, now, afterCommit }) => {
    const post = await loadPost(tx, input.postId);
    if (post.authorId === viewer.memberId)
      throw new ConflictError("That's your own post. Share it around instead.");
    if (!isCollabOpen(post, now)) throw new ConflictError("This post is closed now.");
    const [already] = await tx
      .select({ postId: collabInterests.postId })
      .from(collabInterests)
      .where(and(eq(collabInterests.postId, post.id), eq(collabInterests.memberId, viewer.memberId)))
      .limit(1);
    if (already) {
      await tx
        .update(collabInterests)
        .set({ note: input.note })
        .where(and(eq(collabInterests.postId, post.id), eq(collabInterests.memberId, viewer.memberId)));
      return { first: false };
    }
    await tx.insert(collabInterests).values({ postId: post.id, memberId: viewer.memberId, note: input.note });
    await notify(
      tx,
      {
        recipients: [post.authorId],
        type: "collab.interest",
        title: `${viewer.name} is interested in “${post.title}”`,
        body: input.note,
        link: `/collab/${post.id}`,
        actorId: viewer.memberId,
        entity: { type: "collab_post", id: post.id },
      },
      afterCommit,
    );
    return { first: true };
  },
);

export const withdrawInterest = action(collabPostIdSchema, async (input, { viewer, tx }) => {
  await tx
    .delete(collabInterests)
    .where(and(eq(collabInterests.postId, input.postId), eq(collabInterests.memberId, viewer.memberId)));
  return { postId: input.postId };
});
