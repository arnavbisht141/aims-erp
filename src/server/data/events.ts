import "server-only";
import { and, asc, count, desc, eq, inArray, ne } from "drizzle-orm";
import type { PersonRef } from "@/components/shared/person-chip";
import type { ContentPlatform, ContentStatus } from "@/features/content/schema";
import type { EventStatus } from "@/features/events/schema";
import { can, type Viewer } from "@/server/authz/access";
import { db, type Queryable } from "@/server/db";
import {
  contentItems,
  eventOrganizers,
  events,
  members,
  volunteerSignups,
  volunteerSlots,
} from "@/server/db/schema";
import { listTasksForContext, type TaskListItem } from "./tasks";

/**
 * Events DAL (docs/modules/09 §2, minimal per Open C12). Everyone with `event.view` sees events and
 * slot counts; the volunteer roster (names) is for the event's managers only.
 */

/** `event.manage` holders and the event's listed organizers run an event. */
export const canManageEvent = (v: Viewer, e: { organizerIds: readonly string[] }) =>
  can(v, "event.manage") || e.organizerIds.includes(v.memberId);

export async function eventOrganizerIds(q: Queryable, eventId: string): Promise<string[]> {
  const rows = await q
    .select({ memberId: eventOrganizers.memberId })
    .from(eventOrganizers)
    .where(eq(eventOrganizers.eventId, eventId));
  return rows.map((r) => r.memberId);
}

async function organizersFor(eventIds: readonly string[]): Promise<Map<string, PersonRef[]>> {
  const out = new Map<string, PersonRef[]>();
  if (eventIds.length === 0) return out;
  const rows = await db
    .select({
      eventId: eventOrganizers.eventId,
      id: members.id,
      name: members.name,
      avatarUrl: members.avatarUrl,
    })
    .from(eventOrganizers)
    .innerJoin(members, eq(members.id, eventOrganizers.memberId))
    .where(inArray(eventOrganizers.eventId, [...eventIds]))
    .orderBy(asc(members.name));
  for (const r of rows)
    out.set(r.eventId, [...(out.get(r.eventId) ?? []), { id: r.id, name: r.name, avatarUrl: r.avatarUrl }]);
  return out;
}

export type EventListItem = {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string;
  venue: string | null;
  status: EventStatus;
  organizers: PersonRef[];
  slotCount: number;
  openSpots: number;
  mySignups: number;
};

const STATUS_RANK: Record<EventStatus, number> = { live: 0, planning: 1, done: 2 };

/** Live first, then upcoming (soonest first), then done (most recent first). Null without `event.view`. */
export async function listEvents(viewer: Viewer): Promise<EventListItem[] | null> {
  if (!can(viewer, "event.view")) return null;
  const rows = await db
    .select({
      id: events.id,
      name: events.name,
      startsOn: events.startsOn,
      endsOn: events.endsOn,
      venue: events.venue,
      status: events.status,
    })
    .from(events)
    .orderBy(desc(events.startsOn))
    .limit(200);
  const ids = rows.map((r) => r.id);
  const [organizers, slots, signups] = await Promise.all([
    organizersFor(ids),
    ids.length
      ? db
          .select({
            id: volunteerSlots.id,
            eventId: volunteerSlots.eventId,
            capacity: volunteerSlots.capacity,
          })
          .from(volunteerSlots)
          .where(inArray(volunteerSlots.eventId, ids))
      : Promise.resolve([]),
    ids.length
      ? db
          .select({ slotId: volunteerSignups.slotId, memberId: volunteerSignups.memberId })
          .from(volunteerSignups)
          .innerJoin(volunteerSlots, eq(volunteerSlots.id, volunteerSignups.slotId))
          .where(inArray(volunteerSlots.eventId, ids))
      : Promise.resolve([]),
  ]);
  return rows
    .map((r) => {
      const mine = slots.filter((s) => s.eventId === r.id);
      const taken = (slotId: string) => signups.filter((s) => s.slotId === slotId).length;
      return {
        ...r,
        organizers: organizers.get(r.id) ?? [],
        slotCount: mine.length,
        openSpots: mine.reduce((sum, s) => sum + Math.max(0, s.capacity - taken(s.id)), 0),
        mySignups: signups.filter(
          (s) => s.memberId === viewer.memberId && mine.some((m) => m.id === s.slotId),
        ).length,
      };
    })
    .sort((a, b) => {
      if (a.status !== b.status) return STATUS_RANK[a.status] - STATUS_RANK[b.status];
      return a.status === "done"
        ? b.startsOn.localeCompare(a.startsOn)
        : a.startsOn.localeCompare(b.startsOn);
    });
}

export type SlotView = {
  id: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  capacity: number;
  taken: number;
  mine: boolean;
  /** Names of who signed up: managers only. */
  roster: PersonRef[] | null;
};

export type EventDetail = {
  id: string;
  name: string;
  descriptionMd: string;
  startsOn: string;
  endsOn: string;
  venue: string | null;
  status: EventStatus;
  organizers: PersonRef[];
  slots: SlotView[];
  tasks: TaskListItem[];
  content: {
    id: string;
    title: string;
    status: ContentStatus;
    platform: ContentPlatform;
    plannedFor: Date | null;
  }[];
  canManage: boolean;
  /** Deleting an event is for `event.manage` holders, not every listed organizer. */
  canDelete: boolean;
  /** Can add tasks linked to this event. */
  canAddTasks: boolean;
  canVolunteer: boolean;
};

export async function getEvent(viewer: Viewer, id: string): Promise<EventDetail | null> {
  if (!can(viewer, "event.view")) return null;
  const [e] = await db.select().from(events).where(eq(events.id, id)).limit(1);
  if (!e) return null;
  const organizers = (await organizersFor([e.id])).get(e.id) ?? [];
  const canManage = canManageEvent(viewer, { organizerIds: organizers.map((o) => o.id) });

  const [slotRows, signupRows, linkedTasks, content] = await Promise.all([
    db
      .select()
      .from(volunteerSlots)
      .where(eq(volunteerSlots.eventId, e.id))
      .orderBy(asc(volunteerSlots.startsAt)),
    db
      .select({
        slotId: volunteerSignups.slotId,
        memberId: members.id,
        name: members.name,
        avatarUrl: members.avatarUrl,
      })
      .from(volunteerSignups)
      .innerJoin(volunteerSlots, eq(volunteerSlots.id, volunteerSignups.slotId))
      .innerJoin(members, eq(members.id, volunteerSignups.memberId))
      .where(eq(volunteerSlots.eventId, e.id))
      .orderBy(asc(volunteerSignups.createdAt)),
    listTasksForContext(viewer, "event", e.id),
    can(viewer, "content.view")
      ? db
          .select({
            id: contentItems.id,
            title: contentItems.title,
            status: contentItems.status,
            platform: contentItems.platform,
            plannedFor: contentItems.plannedFor,
          })
          .from(contentItems)
          .where(eq(contentItems.eventId, e.id))
          .orderBy(asc(contentItems.plannedFor))
      : Promise.resolve([]),
  ]);

  return {
    id: e.id,
    name: e.name,
    descriptionMd: e.descriptionMd,
    startsOn: e.startsOn,
    endsOn: e.endsOn,
    venue: e.venue,
    status: e.status,
    organizers,
    slots: slotRows.map((s) => {
      const people = signupRows.filter((r) => r.slotId === s.id);
      return {
        id: s.id,
        title: s.title,
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        capacity: s.capacity,
        taken: people.length,
        mine: people.some((p) => p.memberId === viewer.memberId),
        roster: canManage
          ? people.map((p) => ({ id: p.memberId, name: p.name, avatarUrl: p.avatarUrl }))
          : null,
      };
    }),
    tasks: linkedTasks,
    content,
    canManage,
    canDelete: can(viewer, "event.manage"),
    canAddTasks: canManage && can(viewer, "task.create"),
    canVolunteer: can(viewer, "event.volunteer") && e.status !== "done",
  };
}

export type EventEditData = {
  id: string;
  name: string;
  descriptionMd: string;
  startsOn: string;
  endsOn: string;
  venue: string | null;
  status: EventStatus;
  organizerIds: string[];
};

export async function getEventForEdit(
  viewer: Viewer,
  id: string,
): Promise<{ event: EventEditData; organizers: PersonRef[]; canManage: boolean } | null> {
  if (!can(viewer, "event.view")) return null;
  const [e] = await db.select().from(events).where(eq(events.id, id)).limit(1);
  if (!e) return null;
  const organizers = (await organizersFor([e.id])).get(e.id) ?? [];
  const organizerIds = organizers.map((o) => o.id);
  return {
    event: {
      id: e.id,
      name: e.name,
      descriptionMd: e.descriptionMd,
      startsOn: e.startsOn,
      endsOn: e.endsOn,
      venue: e.venue,
      status: e.status,
      organizerIds,
    },
    organizers,
    canManage: canManageEvent(viewer, { organizerIds }),
  };
}

/** Events to link from forms (content items, tasks): everything not done. */
export async function listEventOptions(viewer: Viewer): Promise<{ id: string; label: string }[]> {
  if (!can(viewer, "event.view")) return [];
  const rows = await db
    .select({ id: events.id, label: events.name })
    .from(events)
    .where(ne(events.status, "done"))
    .orderBy(asc(events.startsOn));
  return rows;
}

/** Members who can be listed as organizers (active, not inactive). */
export async function listOrganizerOptions(viewer: Viewer): Promise<PersonRef[]> {
  if (!can(viewer, "event.view")) return [];
  return db
    .select({ id: members.id, name: members.name, avatarUrl: members.avatarUrl })
    .from(members)
    .where(and(ne(members.status, "inactive"), ne(members.status, "alumni")))
    .orderBy(asc(members.name));
}

/** Count of signups in a slot (used inside the signup transaction). */
export async function slotTaken(q: Queryable, slotId: string): Promise<number> {
  const [r] = await q
    .select({ n: count() })
    .from(volunteerSignups)
    .where(eq(volunteerSignups.slotId, slotId));
  return r?.n ?? 0;
}
