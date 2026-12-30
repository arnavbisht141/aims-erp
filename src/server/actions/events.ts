"use server";
import { and, eq, inArray, ne } from "drizzle-orm";
import {
  createEventSchema,
  createSlotSchema,
  deleteEventSchema,
  slotIdSchema,
  updateEventSchema,
} from "@/features/events/schema";
import { assertCan, can, type Viewer } from "@/server/authz/access";
import type { Tx } from "@/server/db";
import {
  eventOrganizers,
  events,
  members,
  tasks,
  volunteerSignups,
  volunteerSlots,
} from "@/server/db/schema";
import { canManageEvent, eventOrganizerIds, slotTaken } from "@/server/data/events";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { awardBadge } from "@/server/services/badges";
import { action } from "./_action";

/**
 * Events and volunteer slots (docs/modules/09 §2, minimal per Open C12). `event.manage` creates;
 * managers and listed organizers run an event; anyone with `event.volunteer` signs up. Slot capacity
 * is enforced inside the transaction with a row lock on the slot.
 */

async function validOrganizers(tx: Tx, ids: readonly string[]): Promise<string[]> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return [];
  const rows = await tx
    .select({ id: members.id })
    .from(members)
    .where(and(inArray(members.id, unique), ne(members.status, "inactive")));
  if (rows.length !== unique.length)
    throw new ValidationError("Check the highlighted fields.", {
      organizerIds: ["Pick organizers from the list."],
    });
  return unique;
}

async function loadEvent(tx: Tx, viewer: Viewer, eventId: string) {
  if (!can(viewer, "event.view")) throw new NotFoundError();
  const [e] = await tx.select().from(events).where(eq(events.id, eventId)).limit(1);
  if (!e) throw new NotFoundError("We couldn't find that event.");
  const organizerIds = await eventOrganizerIds(tx, e.id);
  return { ...e, organizerIds };
}

export const createEvent = action(createEventSchema, async (input, { viewer, tx }) => {
  assertCan(viewer, "event.manage", "Only council and event organizers can create events.");
  const organizers = await validOrganizers(tx, [viewer.memberId, ...input.organizerIds]);
  const [e] = await tx
    .insert(events)
    .values({
      name: input.name,
      descriptionMd: input.descriptionMd,
      startsOn: input.startsOn,
      endsOn: input.endsOn,
      venue: input.venue,
      status: input.status,
      createdBy: viewer.memberId,
    })
    .returning({ id: events.id });
  if (!e) throw new Error("event insert failed");
  await tx.insert(eventOrganizers).values(organizers.map((memberId) => ({ eventId: e.id, memberId })));
  return { id: e.id };
});

export const updateEvent = action(updateEventSchema, async (input, { viewer, tx }) => {
  const e = await loadEvent(tx, viewer, input.eventId);
  if (!canManageEvent(viewer, e)) throw new ForbiddenError("Only this event's organizers can edit it.");
  const organizers = await validOrganizers(tx, input.organizerIds);
  if (organizers.length === 0)
    throw new ValidationError("Check the highlighted fields.", {
      organizerIds: ["An event needs at least one organizer."],
    });
  await tx
    .update(events)
    .set({
      name: input.name,
      descriptionMd: input.descriptionMd,
      startsOn: input.startsOn,
      endsOn: input.endsOn,
      venue: input.venue,
      status: input.status,
    })
    .where(eq(events.id, e.id));
  await tx.delete(eventOrganizers).where(eq(eventOrganizers.eventId, e.id));
  await tx.insert(eventOrganizers).values(organizers.map((memberId) => ({ eventId: e.id, memberId })));
  return { id: e.id };
});

export const deleteEvent = action(deleteEventSchema, async (input, { viewer, tx }) => {
  const e = await loadEvent(tx, viewer, input.eventId);
  assertCan(viewer, "event.manage", "Only council and event organizers can delete events.");
  // Linked tasks stay (people may still be working on them) but lose the dangling link.
  await tx
    .update(tasks)
    .set({ contextType: null, contextId: null })
    .where(and(eq(tasks.contextType, "event"), eq(tasks.contextId, e.id)));
  await tx.delete(events).where(eq(events.id, e.id));
  return { id: e.id };
});

export const createSlot = action(createSlotSchema, async (input, { viewer, tx }) => {
  const e = await loadEvent(tx, viewer, input.eventId);
  if (!canManageEvent(viewer, e))
    throw new ForbiddenError("Only this event's organizers can add volunteer slots.");
  const [s] = await tx
    .insert(volunteerSlots)
    .values({
      eventId: e.id,
      title: input.title,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      capacity: input.capacity,
    })
    .returning({ id: volunteerSlots.id });
  return { id: s?.id ?? null };
});

async function loadSlot(tx: Tx, slotId: string, lock: boolean) {
  const base = tx.select().from(volunteerSlots).where(eq(volunteerSlots.id, slotId)).limit(1);
  const [s] = lock ? await base.for("update") : await base;
  if (!s) throw new NotFoundError("That slot is gone.");
  return s;
}

export const deleteSlot = action(slotIdSchema, async (input, { viewer, tx }) => {
  const s = await loadSlot(tx, input.slotId, false);
  const e = await loadEvent(tx, viewer, s.eventId);
  if (!canManageEvent(viewer, e)) throw new ForbiddenError("Only this event's organizers can remove slots.");
  await tx.delete(volunteerSlots).where(eq(volunteerSlots.id, s.id));
  return { id: s.id };
});

export const signUpForSlot = action(slotIdSchema, async (input, { viewer, tx, afterCommit }) => {
  assertCan(viewer, "event.volunteer", "Volunteer sign-ups aren't open to you.");
  // Lock the slot row so two people can't take the last spot at the same time.
  const s = await loadSlot(tx, input.slotId, true);
  const e = await loadEvent(tx, viewer, s.eventId);
  if (e.status === "done") throw new ConflictError("This event's over. Thanks for checking!");
  const [already] = await tx
    .select({ slotId: volunteerSignups.slotId })
    .from(volunteerSignups)
    .where(and(eq(volunteerSignups.slotId, s.id), eq(volunteerSignups.memberId, viewer.memberId)))
    .limit(1);
  if (already) throw new ConflictError("You're already on this slot.");
  if ((await slotTaken(tx, s.id)) >= s.capacity)
    throw new ConflictError("That slot just filled up. Try another one.");
  await tx.insert(volunteerSignups).values({ slotId: s.id, memberId: viewer.memberId });
  await awardBadge(tx, { memberId: viewer.memberId, badgeKey: "volunteer" }, afterCommit);
  return { slotId: s.id };
});

export const cancelSignup = action(slotIdSchema, async (input, { viewer, tx }) => {
  const s = await loadSlot(tx, input.slotId, true);
  await loadEvent(tx, viewer, s.eventId);
  const removed = await tx
    .delete(volunteerSignups)
    .where(and(eq(volunteerSignups.slotId, s.id), eq(volunteerSignups.memberId, viewer.memberId)))
    .returning({ slotId: volunteerSignups.slotId });
  if (removed.length === 0) throw new NotFoundError("You weren't signed up for that slot.");
  return { slotId: s.id };
});
