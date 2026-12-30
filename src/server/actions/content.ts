"use server";
import { and, eq, inArray, ne } from "drizzle-orm";
import {
  contentStatusSchema,
  createContentSchema,
  deleteContentSchema,
  updateContentSchema,
} from "@/features/content/schema";
import { assertCan, type Viewer } from "@/server/authz/access";
import { canEditContentItem } from "@/server/authz/policies";
import type { Tx } from "@/server/db";
import { contentCollaborators, contentItems, members } from "@/server/db/schema";
import { canViewEntity } from "@/server/data/comments";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { action } from "./_action";

/**
 * Content calendar (docs/modules/09 §3). `content.manage` creates; the owner or a manager edits,
 * moves and deletes (docs/03 §6 canEditContentItem). No approval step [Open C13 default].
 */

type Links = {
  ownerId: string | null;
  collaboratorIds: string[];
  eventId: string | null;
  projectId: string | null;
};

async function validateLinks(
  tx: Tx,
  viewer: Viewer,
  input: Links,
): Promise<{ ownerId: string; collaboratorIds: string[] }> {
  const ownerId = input.ownerId ?? viewer.memberId;
  const collaboratorIds = [...new Set(input.collaboratorIds)].filter((id) => id !== ownerId);
  const people = [ownerId, ...collaboratorIds];
  const found = await tx
    .select({ id: members.id })
    .from(members)
    .where(and(inArray(members.id, people), ne(members.status, "inactive")));
  if (!found.some((m) => m.id === ownerId))
    throw new ValidationError("Check the highlighted fields.", { ownerId: ["Pick an owner from the list."] });
  if (found.length !== people.length)
    throw new ValidationError("Check the highlighted fields.", {
      collaboratorIds: ["Pick collaborators from the list."],
    });
  if (input.eventId && !(await canViewEntity(viewer, "event", input.eventId, tx))) {
    throw new ValidationError("Check the highlighted fields.", { eventId: ["That event isn't available."] });
  }
  if (input.projectId && !(await canViewEntity(viewer, "project", input.projectId, tx))) {
    throw new ValidationError("Check the highlighted fields.", {
      projectId: ["That project isn't available."],
    });
  }
  return { ownerId, collaboratorIds };
}

async function setCollaborators(tx: Tx, itemId: string, ids: string[]) {
  await tx.delete(contentCollaborators).where(eq(contentCollaborators.contentItemId, itemId));
  if (ids.length)
    await tx
      .insert(contentCollaborators)
      .values(ids.map((memberId) => ({ contentItemId: itemId, memberId })));
}

export const createContentItem = action(createContentSchema, async (input, { viewer, tx }) => {
  assertCan(viewer, "content.manage", "Only reel managers and council can add to the content calendar.");
  const { ownerId, collaboratorIds } = await validateLinks(tx, viewer, input);
  const [c] = await tx
    .insert(contentItems)
    .values({
      title: input.title,
      platform: input.platform,
      plannedFor: input.plannedFor,
      status: input.status,
      ownerId,
      brief: input.brief,
      assetUrl: input.assetUrl,
      postUrl: input.postUrl,
      eventId: input.eventId,
      projectId: input.projectId,
    })
    .returning({ id: contentItems.id });
  if (!c) throw new Error("content insert failed");
  await setCollaborators(tx, c.id, collaboratorIds);
  return { id: c.id };
});

async function loadItem(tx: Tx, viewer: Viewer, itemId: string) {
  assertCan(viewer, "content.view");
  const [c] = await tx.select().from(contentItems).where(eq(contentItems.id, itemId)).limit(1);
  if (!c) throw new NotFoundError("We couldn't find that content item.");
  if (!canEditContentItem(viewer, c))
    throw new ForbiddenError("Only the owner or a reel manager can change this.");
  return c;
}

export const updateContentItem = action(updateContentSchema, async (input, { viewer, tx }) => {
  const c = await loadItem(tx, viewer, input.itemId);
  const { ownerId, collaboratorIds } = await validateLinks(tx, viewer, input);
  await tx
    .update(contentItems)
    .set({
      title: input.title,
      platform: input.platform,
      plannedFor: input.plannedFor,
      status: input.status,
      ownerId,
      brief: input.brief,
      assetUrl: input.assetUrl,
      postUrl: input.postUrl,
      eventId: input.eventId,
      projectId: input.projectId,
    })
    .where(eq(contentItems.id, c.id));
  await setCollaborators(tx, c.id, collaboratorIds);
  return { id: c.id };
});

export const updateContentStatus = action(contentStatusSchema, async (input, { viewer, tx }) => {
  const c = await loadItem(tx, viewer, input.itemId);
  if (c.status !== input.status)
    await tx.update(contentItems).set({ status: input.status }).where(eq(contentItems.id, c.id));
  return { id: c.id, status: input.status };
});

export const deleteContentItem = action(deleteContentSchema, async (input, { viewer, tx }) => {
  const c = await loadItem(tx, viewer, input.itemId);
  await tx.delete(contentItems).where(eq(contentItems.id, c.id));
  return { id: c.id };
});
