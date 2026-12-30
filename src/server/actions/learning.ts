"use server";
import { and, eq, ne, sql } from "drizzle-orm";
import { formatDate } from "@/lib/dates";
import {
  addLearningItemSchema,
  learningItemIdSchema,
  learningStatusSchema,
  updateLearningItemSchema,
} from "@/lib/schemas/learning";
import { assertCan, can } from "@/server/authz/access";
import type { Tx } from "@/server/db";
import { learningItems, members } from "@/server/db/schema";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { notify } from "@/server/services/notify";
import type { ActionContext } from "./_action";
import { action } from "./_action";

/**
 * Learning progress actions (docs/modules/08). The learner updates their own status;
 * `learning.manage` (core, council) adds items and updates anyone's.
 */

async function loadItem(tx: Tx, viewer: ActionContext["viewer"], id: string) {
  const [item] = await tx.select().from(learningItems).where(eq(learningItems.id, id)).limit(1);
  // Someone else's item you can't even see looks the same as a missing one (03 §5.4).
  if (!item || (item.memberId !== viewer.memberId && !can(viewer, "learning.view_all")))
    throw new NotFoundError();
  return item;
}

export const setLearningStatus = action(learningStatusSchema, async ({ id, status }, { viewer, tx }) => {
  const item = await loadItem(tx, viewer, id);
  const own = item.memberId === viewer.memberId;
  if (!own && !can(viewer, "learning.manage"))
    throw new ForbiddenError("Only they (or a co-head or council member) can update this.");
  await tx.update(learningItems).set({ status }).where(eq(learningItems.id, id));
  let allDone = false;
  if (own && status === "completed") {
    const [left] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(learningItems)
      .where(and(eq(learningItems.memberId, viewer.memberId), ne(learningItems.status, "completed")));
    allDone = Number(left?.n ?? 0) === 0;
  }
  return { id, status, allDone };
});

export const addLearningItem = action(
  addLearningItemSchema,
  async ({ memberId, title, dueDate }, { viewer, tx, afterCommit }) => {
    assertCan(viewer, "learning.manage", "Adding learning items is for co-heads and council.");
    const [learner] = await tx
      .select({ id: members.id, status: members.status })
      .from(members)
      .where(eq(members.id, memberId))
      .limit(1);
    if (!learner || learner.status !== "active")
      throw new NotFoundError("That person isn't an active member.");
    const [row] = await tx
      .insert(learningItems)
      .values({ memberId, kind: "item", title, dueDate, assignedBy: viewer.memberId })
      .returning({ id: learningItems.id });
    await notify(
      tx,
      {
        recipients: [memberId],
        type: "learning.assigned",
        title: `New on your learning list: ${title}`,
        body: dueDate ? `Due ${formatDate(`${dueDate}T12:00:00+05:30`)}.` : null,
        link: "/learning",
        actorId: viewer.memberId,
        entity: { type: "learning_item", id: row!.id },
      },
      afterCommit,
    );
    return { id: row!.id };
  },
);

/** Edit a standalone item's title or any item's due date. A resource item keeps the resource's title. */
export const updateLearningItem = action(
  updateLearningItemSchema,
  async ({ id, title, dueDate }, { viewer, tx }) => {
    assertCan(viewer, "learning.manage", "Editing learning items is for co-heads and council.");
    const item = await loadItem(tx, viewer, id);
    await tx
      .update(learningItems)
      .set(item.kind === "item" ? { title, dueDate } : { dueDate })
      .where(eq(learningItems.id, id));
    return { id };
  },
);

export const removeLearningItem = action(learningItemIdSchema, async ({ id }, { viewer, tx }) => {
  assertCan(viewer, "learning.manage", "Removing learning items is for co-heads and council.");
  await loadItem(tx, viewer, id);
  await tx.delete(learningItems).where(eq(learningItems.id, id));
  return { id };
});
