import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import {
  addLearningItem,
  removeLearningItem,
  setLearningStatus,
  updateLearningItem,
} from "@/server/actions/learning";
import { assignResource, suggestResource, updateResource } from "@/server/actions/resources";
import {
  getLearningFor,
  getMyLearning,
  getMyLearningSummary,
  listLearnerProgress,
} from "@/server/data/learning";
import { db } from "@/server/db";
import { learningItems, notifications } from "@/server/db/schema";
import { createTestDb } from "../helpers/db";
import { NOW, createCast, createMember, grantRole, viewerFor, type Cast } from "../helpers/factories";
import { actAs } from "../helpers/state";

vi.mock("@/server/services/link-preview", () => ({ fetchLinkPreview: vi.fn(async () => null) }));

const DAY = 86_400_000;

let t: Awaited<ReturnType<typeof createTestDb>>;
let cast: Cast;
let curator: Awaited<ReturnType<typeof createMember>>;
let resourceId: string;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  t = await createTestDb();
  cast = await createCast();
  curator = await createMember({ name: "Tara Bose", tier: "member" });
  await grantRole(curator.id, "resource_curator");

  actAs(await viewerFor(cast.council.id));
  const res = await suggestResource({
    title: "CS229 notes",
    url: "https://example.com/cs229",
    type: "course",
    topic: "Machine Learning",
  });
  if (!res.ok) throw new Error(JSON.stringify(res.error));
  resourceId = res.data.id;
  actAs(await viewerFor(cast.core.id));
  await assignResource({ resourceId, group: "first_years", dueDate: "2027-01-20" });
});
afterAll(async () => {
  vi.useRealTimers();
  await t.close();
});

async function itemOf(memberId: string, rid = resourceId) {
  const [row] = await db
    .select()
    .from(learningItems)
    .where(and(eq(learningItems.memberId, memberId), eq(learningItems.resourceId, rid)));
  if (!row) throw new Error("no item");
  return row;
}

async function addItem(as: { id: string }, memberId: string, title = "Read chapter 2", dueDate?: string) {
  actAs(await viewerFor(as.id));
  const res = await addLearningItem({ memberId, title, dueDate });
  if (!res.ok) throw new Error(JSON.stringify(res.error));
  return res.data.id;
}

describe("status updates (module 08 acceptance)", () => {
  it("the learner's update shows on their list and in the core/council progress view", async () => {
    const item = await itemOf(cast.firstYear.id);
    actAs(await viewerFor(cast.firstYear.id));
    expect(await setLearningStatus({ id: item.id, status: "in_progress" })).toMatchObject({
      ok: true,
      data: { status: "in_progress", allDone: false },
    });

    const mine = await getMyLearning(await viewerFor(cast.firstYear.id));
    expect(mine.entries.find((e) => e.id === item.id)).toMatchObject({
      status: "in_progress",
      kind: "resource",
      title: "CS229 notes",
      dueDate: "2027-01-20",
      resource: { id: resourceId, url: "https://example.com/cs229" },
      assignedBy: { id: cast.core.id },
    });

    for (const who of [cast.core, cast.council, cast.honorable]) {
      const rows = await listLearnerProgress(await viewerFor(who.id));
      const row = rows?.find((r) => r.member.id === cast.firstYear.id);
      expect(row?.entries.find((e) => e.id === item.id)?.status).toBe("in_progress");
      expect(row?.progress).toMatchObject({ total: 1, in_progress: 1, percent: 0 });
    }
  });

  it("co-heads and council can update anyone's status; honorable can look but not touch", async () => {
    const item = await itemOf(cast.firstYear2.id);
    actAs(await viewerFor(cast.honorable.id));
    expect(await setLearningStatus({ id: item.id, status: "completed" })).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
    actAs(await viewerFor(cast.core.id));
    // Completing someone else's last item doesn't trigger *their* celebration from your screen.
    expect(await setLearningStatus({ id: item.id, status: "completed" })).toMatchObject({
      ok: true,
      data: { allDone: false },
    });
    actAs(await viewerFor(cast.council.id));
    expect((await setLearningStatus({ id: item.id, status: "not_started" })).ok).toBe(true);
    expect((await itemOf(cast.firstYear2.id)).status).toBe("not_started");
  });

  it("finishing your last item says so (the checklist celebrates)", async () => {
    const learner = await createMember({ name: "Ira Learner", tier: "member" });
    const a = await addItem(cast.core, learner.id, "Set up Python");
    const b = await addItem(cast.core, learner.id, "Kaggle intro");
    actAs(await viewerFor(learner.id));
    expect(await setLearningStatus({ id: a, status: "completed" })).toMatchObject({
      ok: true,
      data: { allDone: false },
    });
    expect(await setLearningStatus({ id: b, status: "completed" })).toMatchObject({
      ok: true,
      data: { allDone: true },
    });
    expect((await getMyLearning(await viewerFor(learner.id))).progress).toMatchObject({
      total: 2,
      completed: 2,
      percent: 100,
    });
  });
});

describe("privacy (03 §5.4): a 1st year can never fetch another person's learning", () => {
  it("getLearningFor: self always; others only with learning.view_all", async () => {
    const target = cast.firstYear2.id;
    for (const who of [cast.firstYear, cast.attendanceManager, curator]) {
      expect(await getLearningFor(await viewerFor(who.id), target)).toBeNull();
      expect(await getLearningFor(await viewerFor(who.id), who.id)).not.toBeNull();
    }
    for (const who of [cast.core, cast.council, cast.honorable, cast.alumni, cast.techAdmin]) {
      const list = await getLearningFor(await viewerFor(who.id), target);
      expect(list?.member.id).toBe(target);
      expect(list?.entries.length).toBeGreaterThan(0);
    }
  });

  it("the progress view is for learning.view_all only", async () => {
    for (const who of [cast.firstYear, cast.firstYear2, cast.attendanceManager, curator]) {
      expect(await listLearnerProgress(await viewerFor(who.id))).toBeNull();
    }
    for (const who of [cast.core, cast.council, cast.honorable, cast.techAdmin]) {
      expect(await listLearnerProgress(await viewerFor(who.id))).not.toBeNull();
    }
  });

  it("my list never includes anyone else's items", async () => {
    const mine = await getMyLearning(await viewerFor(cast.firstYear.id));
    const others = await db
      .select({ id: learningItems.id })
      .from(learningItems)
      .where(eq(learningItems.memberId, cast.firstYear2.id));
    const ownIds = new Set(mine.entries.map((e) => e.id));
    expect(others.some((o) => ownIds.has(o.id))).toBe(false);
  });

  it("a 1st year can't read or change another person's item through actions either", async () => {
    const theirs = await itemOf(cast.firstYear2.id);
    actAs(await viewerFor(cast.firstYear.id));
    // Looks the same as a missing item: no hint that it exists.
    expect(await setLearningStatus({ id: theirs.id, status: "completed" })).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(await updateLearningItem({ id: theirs.id, title: "x" })).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
    expect(await removeLearningItem({ id: theirs.id })).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
    expect(await addLearningItem({ memberId: cast.firstYear2.id, title: "Do my homework" })).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
    expect((await itemOf(cast.firstYear2.id)).status).toBe("not_started");
  });
});

describe("managing items (learning.manage)", () => {
  it("a co-head can add an item to a 1st year; they see it and get a heads-up", async () => {
    const id = await addItem(cast.core, cast.firstYear.id, "Finish the NumPy exercises", "2027-01-10");
    const entry = (await getMyLearning(await viewerFor(cast.firstYear.id))).entries.find((e) => e.id === id);
    expect(entry).toMatchObject({
      kind: "item",
      title: "Finish the NumPy exercises",
      status: "not_started",
      resource: null,
      assignedBy: { id: cast.core.id },
    });

    const [note] = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.recipientId, cast.firstYear.id), eq(notifications.entityId, id)));
    expect(note).toMatchObject({
      type: "learning.assigned",
      title: "New on your learning list: Finish the NumPy exercises",
      body: "Due 10 Jan 2027.",
      link: "/learning",
    });
  });

  it("honorable, curators and 1st years can't add items; inactive people can't receive them", async () => {
    for (const who of [cast.honorable, curator, cast.attendanceManager]) {
      actAs(await viewerFor(who.id));
      expect(await addLearningItem({ memberId: cast.firstYear.id, title: "Extra" })).toMatchObject({
        ok: false,
        error: { code: "forbidden" },
      });
    }
    const gone = await createMember({ name: "Left Society", tier: "member", status: "inactive" });
    actAs(await viewerFor(cast.council.id));
    expect(await addLearningItem({ memberId: gone.id, title: "Extra" })).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
  });

  it("editing: standalone items take a new title; resource items keep the resource's (current) title", async () => {
    const standalone = await addItem(cast.council, cast.firstYear2.id, "Old title");
    const resourceItem = await itemOf(cast.firstYear2.id);
    actAs(await viewerFor(cast.core.id));
    expect((await updateLearningItem({ id: standalone, title: "New title", dueDate: "2027-02-01" })).ok).toBe(
      true,
    );
    expect(
      (await updateLearningItem({ id: resourceItem.id, title: "Ignored", dueDate: "2027-02-02" })).ok,
    ).toBe(true);

    actAs(await viewerFor(cast.council.id));
    await updateResource({
      id: resourceId,
      title: "CS229 lecture notes",
      url: "https://example.com/cs229",
      type: "course",
      topic: "Machine Learning",
    });

    const entries = (await getMyLearning(await viewerFor(cast.firstYear2.id))).entries;
    expect(entries.find((e) => e.id === standalone)).toMatchObject({
      title: "New title",
      dueDate: "2027-02-01",
    });
    expect(entries.find((e) => e.id === resourceItem.id)).toMatchObject({
      title: "CS229 lecture notes",
      dueDate: "2027-02-02",
    });
  });

  it("removing is for managers only", async () => {
    const id = await addItem(cast.core, cast.firstYear2.id, "Temporary");
    actAs(await viewerFor(cast.honorable.id));
    expect(await removeLearningItem({ id })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    actAs(await viewerFor(cast.core.id));
    expect((await removeLearningItem({ id })).ok).toBe(true);
    expect(await db.select().from(learningItems).where(eq(learningItems.id, id))).toHaveLength(0);
  });
});

describe("progress maths and the 1st-year view", () => {
  it("completion % = completed ÷ total, rounded; 0 with nothing assigned; Home summary lists what's next", async () => {
    const learner = await createMember({ name: "Om Prakash", tier: "member" });
    expect(await getMyLearningSummary(await viewerFor(learner.id))).toEqual({
      total: 0,
      completed: 0,
      percent: 0,
      next: [],
    });

    const a = await addItem(cast.core, learner.id, "Undated");
    const b = await addItem(cast.core, learner.id, "Due later", "2027-02-10");
    const c = await addItem(cast.core, learner.id, "Due soon", "2027-01-05");
    actAs(await viewerFor(learner.id));
    await setLearningStatus({ id: b, status: "completed" });

    const summary = await getMyLearningSummary(await viewerFor(learner.id));
    expect(summary).toEqual({
      total: 3,
      completed: 1,
      percent: 33,
      next: [
        { id: c, title: "Due soon", dueDate: "2027-01-05" },
        { id: a, title: "Undated", dueDate: null },
      ],
    });
  });

  it("'1st years' scope covers active 1st years only; 'all' adds anyone else with items", async () => {
    const coreLearner = await createMember({ name: "Neel Core", tier: "core" });
    await addItem(cast.council, coreLearner.id, "Mentor training");
    const v = await viewerFor(cast.council.id);

    const firstYears = (await listLearnerProgress(v))!.map((r) => r.member.id);
    expect(firstYears).toEqual(
      expect.arrayContaining([cast.firstYear.id, cast.firstYear2.id, cast.attendanceManager.id]),
    );
    expect(firstYears).not.toContain(coreLearner.id);
    expect(firstYears).not.toContain(cast.core.id);
    expect(firstYears).not.toContain(cast.alumni.id);

    const all = (await listLearnerProgress(v, { scope: "all" }))!.map((r) => r.member.id);
    expect(all).toContain(coreLearner.id);
    expect(all).not.toContain(cast.core.id); // no items, not a 1st year

    const found = (await listLearnerProgress(v, { q: "sara" }))!.map((r) => r.member.id);
    expect(found).toEqual([cast.firstYear2.id]);
  });

  it("'needs a nudge' puts stalled or barely-started learners first and people with nothing assigned last", async () => {
    const stalled = await createMember({ name: "Zed Stalled", tier: "member" });
    const flying = await createMember({ name: "Amy Flying", tier: "member" });
    const empty = await createMember({ name: "Bo Nothing", tier: "member" });
    const s1 = await addItem(cast.core, stalled.id, "Week 1");
    await addItem(cast.core, stalled.id, "Week 2");
    const f1 = await addItem(cast.core, flying.id, "Week 1");
    actAs(await viewerFor(flying.id));
    await setLearningStatus({ id: f1, status: "completed" });
    actAs(await viewerFor(stalled.id));
    await setLearningStatus({ id: s1, status: "completed" }); // 50%, so only "stale" can flag it
    await db
      .update(learningItems)
      .set({ updatedAt: new Date(NOW.getTime() - 20 * DAY) })
      .where(eq(learningItems.memberId, stalled.id));

    const rows = (await listLearnerProgress(await viewerFor(cast.core.id), { sort: "nudge" }))!;
    const row = (id: string) => rows.find((r) => r.member.id === id)!;
    expect(row(stalled.id)).toMatchObject({ stale: true, needsNudge: true, progress: { percent: 50 } });
    expect(row(flying.id)).toMatchObject({ stale: false, needsNudge: false, progress: { percent: 100 } });
    expect(row(empty.id)).toMatchObject({ needsNudge: false, progress: { total: 0, percent: 0 } });

    const order = rows.map((r) => r.member.id);
    expect(order.indexOf(stalled.id)).toBeLessThan(order.indexOf(flying.id));
    expect(order.indexOf(flying.id)).toBeLessThan(order.indexOf(empty.id));
    expect(rows.slice(order.indexOf(empty.id)).every((r) => r.progress.total === 0)).toBe(true);
    expect(rows.filter((r) => r.needsNudge).every((r, i) => rows[i]?.needsNudge)).toBe(true);
  });
});
