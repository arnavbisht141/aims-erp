"use server";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import {
  announcementIdSchema,
  markSeenSchema,
  postAnnouncementSchema,
  updateAnnouncementSchema,
} from "@/features/announcements/schema";
import { assertCan, type Viewer } from "@/server/authz/access";
import type { Tx } from "@/server/db";
import {
  announcementReactions,
  announcementReads,
  announcements,
  comments,
  REACTION_EMOJI,
} from "@/server/db/schema";
import { canEditAnnouncement, previewText } from "@/server/data/announcements";
import { audienceMemberIds, isAnnouncementVisible } from "@/server/data/audience";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { audit } from "@/server/services/audit";
import { notify } from "@/server/services/notify";
import { action, type ActionContext } from "./_action";

/**
 * Announcements (docs/modules/09 §1). Posting needs `announcement.post`; the poster or any
 * announcer edits. `important` notifies the whole audience and emails immediately.
 */

async function notifyImportant(
  tx: Tx,
  ctx: Pick<ActionContext, "viewer" | "now" | "afterCommit">,
  a: { id: string; title: string; bodyMd: string; audience: Parameters<typeof audienceMemberIds>[1] },
) {
  const recipients = await audienceMemberIds(tx, a.audience, ctx.now, { includeAlumni: true });
  await notify(
    tx,
    {
      recipients,
      type: "announcement.important",
      title: a.title,
      body: previewText(a.bodyMd, 200) || null,
      link: `/announcements/${a.id}`,
      actorId: ctx.viewer.memberId,
      entity: { type: "announcement", id: a.id },
    },
    ctx.afterCommit,
  );
}

export const postAnnouncement = action(
  postAnnouncementSchema,
  async (input, { viewer, tx, now, afterCommit }) => {
    assertCan(viewer, "announcement.post", "Only council and announcers can post announcements.");
    const [a] = await tx
      .insert(announcements)
      .values({ ...input, authorId: viewer.memberId })
      .returning({ id: announcements.id });
    if (!a) throw new Error("announcement insert failed");
    if (input.important) await notifyImportant(tx, { viewer, now, afterCommit }, { id: a.id, ...input });
    return { id: a.id };
  },
);

async function loadAnnouncement(tx: Tx, viewer: Viewer, id: string) {
  const [a] = await tx.select().from(announcements).where(eq(announcements.id, id)).limit(1);
  if (!a || !isAnnouncementVisible(viewer, a)) throw new NotFoundError("We couldn't find that announcement.");
  return a;
}

export const updateAnnouncement = action(
  updateAnnouncementSchema,
  async (input, { viewer, tx, now, afterCommit }) => {
    const { announcementId, ...fields } = input;
    const a = await loadAnnouncement(tx, viewer, announcementId);
    if (!canEditAnnouncement(viewer, a))
      throw new ForbiddenError("Only the poster or an announcer can edit this.");
    await tx.update(announcements).set(fields).where(eq(announcements.id, a.id));
    // Turning "important" on later still tells people, once.
    if (fields.important && !a.important)
      await notifyImportant(tx, { viewer, now, afterCommit }, { id: a.id, ...fields });
    return { id: a.id };
  },
);

export const deleteAnnouncement = action(announcementIdSchema, async (input, { viewer, tx }) => {
  const a = await loadAnnouncement(tx, viewer, input.announcementId);
  if (!canEditAnnouncement(viewer, a))
    throw new ForbiddenError("Only the poster or an announcer can delete this.");
  await tx.delete(comments).where(and(eq(comments.parentType, "announcement"), eq(comments.parentId, a.id)));
  await tx.delete(announcements).where(eq(announcements.id, a.id));
  if (a.authorId !== viewer.memberId) {
    await audit(tx, viewer.memberId, "announcement.delete", "announcement", a.id, {
      before: { title: a.title, authorId: a.authorId },
    });
  }
  return { id: a.id };
});

const reactionSchema = z.object({ announcementId: z.uuid(), emoji: z.enum(REACTION_EMOJI) });

/** One reaction per person per emoji: tapping again takes it back. */
export const toggleReaction = action(reactionSchema, async (input, { viewer, tx }) => {
  const a = await loadAnnouncement(tx, viewer, input.announcementId);
  const where = and(
    eq(announcementReactions.announcementId, a.id),
    eq(announcementReactions.memberId, viewer.memberId),
    eq(announcementReactions.emoji, input.emoji),
  );
  const removed = await tx
    .delete(announcementReactions)
    .where(where)
    .returning({ emoji: announcementReactions.emoji });
  if (removed.length === 0) {
    await tx
      .insert(announcementReactions)
      .values({ announcementId: a.id, memberId: viewer.memberId, emoji: input.emoji })
      .onConflictDoNothing();
  }
  return { reacted: removed.length === 0 };
});

/** Clears "new" dots for announcements the viewer has seen (only ones they can actually see). */
export const markAnnouncementsSeen = action(markSeenSchema, async (input, { viewer, tx, now }) => {
  if (input.ids.length === 0) return { count: 0 };
  const rows = await tx
    .select({ id: announcements.id, audience: announcements.audience, authorId: announcements.authorId })
    .from(announcements)
    .where(inArray(announcements.id, input.ids));
  const visible = rows.filter((r) => isAnnouncementVisible(viewer, r));
  if (visible.length === 0) return { count: 0 };
  await tx
    .insert(announcementReads)
    .values(visible.map((r) => ({ announcementId: r.id, memberId: viewer.memberId, readAt: now })))
    .onConflictDoNothing();
  return { count: visible.length };
});
