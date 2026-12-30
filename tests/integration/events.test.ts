import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  cancelSignup,
  createEvent,
  createSlot,
  deleteEvent,
  deleteSlot,
  signUpForSlot,
  updateEvent,
} from "@/server/actions/events";
import { createTask } from "@/server/actions/tasks";
import { getEvent, getEventForEdit, listEvents } from "@/server/data/events";
import { db } from "@/server/db";
import { memberBadges, tasks, volunteerSignups } from "@/server/db/schema";
import { createCast, createMember, grantRole, viewerFor, type Cast } from "../helpers/factories";
import { createTestDb } from "../helpers/db";
import { actAs } from "../helpers/state";

let t: Awaited<ReturnType<typeof createTestDb>>;
let cast: Cast;

beforeAll(async () => {
  t = await createTestDb();
  cast = await createCast();
});
afterAll(() => t.close());

const as = (m: { id: string }) => viewerFor(m.id);
const DAY = 86_400_000;
const localIst = (d: Date) => new Date(d.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 16);

type EventInput = Parameters<typeof createEvent>[0];

async function makeEvent(by: { id: string }, input: Partial<EventInput> = {}) {
  actAs(await as(by));
  const res = await createEvent({
    name: `Hack night ${Math.random().toString(36).slice(2, 6)}`,
    startsOn: "2027-02-14",
    endsOn: "2027-02-15",
    ...input,
  });
  if (!res.ok) throw new Error(res.error.message);
  return res.data.id;
}

async function makeSlot(by: { id: string }, eventId: string, capacity: number) {
  actAs(await as(by));
  const start = new Date(Date.now() + 10 * DAY);
  const res = await createSlot({
    eventId,
    title: "Registration desk",
    startsAt: localIst(start),
    endsAt: localIst(new Date(start.getTime() + 3 * 3_600_000)),
    capacity,
  });
  if (!res.ok || !res.data.id) throw new Error(res.ok ? "no id" : res.error.message);
  return res.data.id;
}

async function signUp(m: { id: string }, slotId: string) {
  actAs(await as(m));
  return signUpForSlot({ slotId });
}

describe("creating and running events", () => {
  it("needs event.manage: council and event organizers yes, co-heads and 1st years no", async () => {
    for (const m of [cast.firstYear, cast.core, cast.honorable]) {
      actAs(await as(m));
      const res = await createEvent({ name: "Fest", startsOn: "2027-02-14", endsOn: "2027-02-14" });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe("forbidden");
    }
    const organizer = await createMember({ name: "Siddharth Rao", tier: "council" });
    await grantRole(cast.firstYear2.id, "event_organizer");
    const id = await makeEvent(cast.firstYear2);
    const e = await getEvent(await as(organizer), id);
    expect(e?.organizers.map((o) => o.id)).toEqual([cast.firstYear2.id]);
  });

  it("rejects an end date before the start date", async () => {
    actAs(await as(cast.council));
    const res = await createEvent({ name: "Backwards", startsOn: "2027-02-14", endsOn: "2027-02-13" });
    expect(!res.ok && res.error.fieldErrors?.endsOn).toEqual([
      "The end date can't be before the start date.",
    ]);
  });

  it("listed organizers edit and add slots, but only event.manage deletes", async () => {
    const id = await makeEvent(cast.council, { organizerIds: [cast.core.id] });
    const coreView = await getEvent(await as(cast.core), id);
    expect(coreView).toMatchObject({ canManage: true, canDelete: false });

    actAs(await as(cast.core));
    const edit = await updateEvent({
      eventId: id,
      name: "Renamed by a co-head",
      startsOn: "2027-02-14",
      endsOn: "2027-02-14",
      organizerIds: [cast.core.id, cast.council.id],
    });
    expect(edit.ok).toBe(true);
    await makeSlot(cast.core, id, 2);
    const del = await deleteEvent({ eventId: id });
    expect(del.ok).toBe(false);
    if (!del.ok) expect(del.error.code).toBe("forbidden");

    actAs(await as(cast.firstYear));
    const outsider = await updateEvent({
      eventId: id,
      name: "Nope",
      startsOn: "2027-02-14",
      endsOn: "2027-02-14",
      organizerIds: [cast.firstYear.id],
    });
    expect(outsider.ok).toBe(false);
    if (!outsider.ok) expect(outsider.error.code).toBe("forbidden");
  });

  it("an event always keeps at least one organizer", async () => {
    const id = await makeEvent(cast.council);
    actAs(await as(cast.council));
    const res = await updateEvent({
      eventId: id,
      name: "No one",
      startsOn: "2027-02-14",
      endsOn: "2027-02-14",
      organizerIds: [],
    });
    expect(!res.ok && res.error.fieldErrors?.organizerIds).toEqual([
      "An event needs at least one organizer.",
    ]);
    expect((await getEventForEdit(await as(cast.council), id))?.event.organizerIds).toEqual([
      cast.council.id,
    ]);
  });
});

describe("volunteer slots", () => {
  it("respect capacity: the last spot goes once, then sign-ups are refused", async () => {
    const id = await makeEvent(cast.council);
    const slot = await makeSlot(cast.council, id, 2);
    expect((await signUp(cast.firstYear, slot)).ok).toBe(true);
    expect((await signUp(cast.core, slot)).ok).toBe(true);
    const third = await signUp(cast.honorable, slot);
    expect(third.ok).toBe(false);
    if (!third.ok)
      expect(third.error).toMatchObject({
        code: "conflict",
        message: "That slot just filled up. Try another one.",
      });
    expect(await db.select().from(volunteerSignups).where(eq(volunteerSignups.slotId, slot))).toHaveLength(2);
  });

  it("hold under simultaneous sign-ups for the last spot", async () => {
    const id = await makeEvent(cast.council);
    const slot = await makeSlot(cast.council, id, 1);
    const [a, b] = await Promise.all([as(cast.firstYear), as(cast.firstYear2)]);
    // Each call reads its viewer from the shared test state, so pin them in sequence before awaiting.
    actAs(a);
    const p1 = signUpForSlot({ slotId: slot });
    actAs(b);
    const p2 = signUpForSlot({ slotId: slot });
    const results = await Promise.all([p1, p2]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await db.select().from(volunteerSignups).where(eq(volunteerSignups.slotId, slot))).toHaveLength(1);
  });

  it("refuse a double sign-up, and cancelling frees the spot", async () => {
    const id = await makeEvent(cast.council);
    const slot = await makeSlot(cast.council, id, 1);
    expect((await signUp(cast.firstYear, slot)).ok).toBe(true);
    const again = await signUp(cast.firstYear, slot);
    expect(!again.ok && again.error.message).toBe("You're already on this slot.");
    actAs(await as(cast.firstYear));
    expect((await cancelSignup({ slotId: slot })).ok).toBe(true);
    expect((await signUp(cast.core, slot)).ok).toBe(true);
    actAs(await as(cast.firstYear));
    const notOn = await cancelSignup({ slotId: slot });
    expect(!notOn.ok && notOn.error.code).toBe("not_found");
  });

  it("are closed once the event is done", async () => {
    const id = await makeEvent(cast.council);
    const slot = await makeSlot(cast.council, id, 5);
    actAs(await as(cast.council));
    await updateEvent({
      eventId: id,
      name: "Finished",
      startsOn: "2027-02-14",
      endsOn: "2027-02-14",
      status: "done",
      organizerIds: [cast.council.id],
    });
    const res = await signUp(cast.firstYear, slot);
    expect(!res.ok && res.error.code).toBe("conflict");
    expect((await getEvent(await as(cast.firstYear), id))?.canVolunteer).toBe(false);
  });

  it("award the Volunteer badge on the first sign-up, once", async () => {
    const volunteer = await createMember({ name: "Tanya Bose", tier: "member" });
    const id = await makeEvent(cast.council);
    const [s1, s2] = [await makeSlot(cast.council, id, 3), await makeSlot(cast.council, id, 3)];
    expect((await signUp(volunteer, s1)).ok).toBe(true);
    expect((await signUp(volunteer, s2)).ok).toBe(true);
    const badges = await db
      .select()
      .from(memberBadges)
      .where(and(eq(memberBadges.memberId, volunteer.id), eq(memberBadges.badgeKey, "volunteer")));
    expect(badges).toHaveLength(1);
  });

  it("can be removed by organizers, taking the sign-ups with them", async () => {
    const id = await makeEvent(cast.council);
    const slot = await makeSlot(cast.council, id, 3);
    await signUp(cast.firstYear, slot);
    actAs(await as(cast.firstYear));
    expect((await deleteSlot({ slotId: slot })).ok).toBe(false);
    actAs(await as(cast.council));
    expect((await deleteSlot({ slotId: slot })).ok).toBe(true);
    expect(await db.select().from(volunteerSignups).where(eq(volunteerSignups.slotId, slot))).toHaveLength(0);
  });
});

describe("roster privacy (docs/03 §5): names only for the event's managers", () => {
  let eventId: string;
  beforeAll(async () => {
    eventId = await makeEvent(cast.council);
    const slot = await makeSlot(cast.council, eventId, 4);
    await signUp(cast.firstYear, slot);
    await signUp(cast.core, slot);
  });

  const cases: [keyof Cast, boolean][] = [
    ["firstYear", false],
    ["core", false],
    ["council", true],
    ["honorable", false],
    ["alumni", false],
    ["techAdmin", true],
  ];
  it.each(cases)("%s sees the roster: %s", async (who, sees) => {
    const e = await getEvent(await as(cast[who]), eventId);
    const slot = e?.slots[0];
    expect(slot?.taken).toBe(2);
    if (sees) expect(slot?.roster?.map((p) => p.id).sort()).toEqual([cast.firstYear.id, cast.core.id].sort());
    else expect(slot?.roster).toBeNull();
  });

  it("a volunteer still sees that they're on the slot", async () => {
    const e = await getEvent(await as(cast.firstYear), eventId);
    expect(e?.slots[0]?.mine).toBe(true);
    expect((await getEvent(await as(cast.firstYear2), eventId))?.slots[0]?.mine).toBe(false);
  });
});

describe("the events list and linked tasks", () => {
  it("orders live, then coming up (soonest first), then done, with open spots and my sign-ups", async () => {
    const later = await makeEvent(cast.council, {
      name: "Later",
      startsOn: "2027-04-01",
      endsOn: "2027-04-01",
    });
    const sooner = await makeEvent(cast.council, {
      name: "Sooner",
      startsOn: "2027-03-01",
      endsOn: "2027-03-01",
    });
    const live = await makeEvent(cast.council, {
      name: "Live now",
      startsOn: "2026-12-29",
      endsOn: "2027-01-05",
      status: "live",
    });
    const done = await makeEvent(cast.council, {
      name: "Over",
      startsOn: "2026-11-01",
      endsOn: "2026-11-01",
      status: "done",
    });
    const slot = await makeSlot(cast.council, sooner, 3);
    await signUp(cast.firstYear2, slot);

    const list = (await listEvents(await as(cast.firstYear2)))!;
    const order = list.map((e) => e.id).filter((id) => [later, sooner, live, done].includes(id));
    expect(order).toEqual([live, sooner, later, done]);
    expect(list.find((e) => e.id === sooner)).toMatchObject({ slotCount: 1, openSpots: 2, mySignups: 1 });
  });

  it("shows linked tasks only to people who can see each task, and deleting the event keeps them", async () => {
    const id = await makeEvent(cast.council);
    actAs(await as(cast.council));
    const task = await createTask({
      title: "Confirm judges",
      assigneeId: cast.core.id,
      context: { type: "event", id },
    });
    if (!task.ok) throw new Error(task.error.message);

    expect((await getEvent(await as(cast.core), id))?.tasks.map((x) => x.id)).toEqual([task.data.id]);
    expect((await getEvent(await as(cast.firstYear), id))?.tasks).toEqual([]);
    expect((await getEvent(await as(cast.council), id))?.canAddTasks).toBe(true);

    actAs(await as(cast.council));
    expect((await deleteEvent({ eventId: id })).ok).toBe(true);
    const [row] = await db.select().from(tasks).where(eq(tasks.id, task.data.id));
    expect(row).toMatchObject({ contextType: null, contextId: null });
    expect(await getEvent(await as(cast.council), id)).toBeNull();
  });
});
