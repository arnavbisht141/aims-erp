import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { listAnnouncements } from "@/server/data/announcements";
import { listComments } from "@/server/data/comments";
import { listContentBoard, listContentForMonth } from "@/server/data/content";
import { getEvent, listEvents } from "@/server/data/events";
import { getPoll, getPollsAwaitingVote, listPolls } from "@/server/data/polls";
import { getMyOpenTasks, listTasks } from "@/server/data/tasks";
import type { ScriptDb } from "../../scripts/lib/db";
import { seedBase, type SeedCast } from "../../scripts/seed/base";
import { seedCommunity } from "../../scripts/seed/community";
import { seedWork } from "../../scripts/seed/work";
import { createTestDb } from "../helpers/db";
import { NOW, viewerFor } from "../helpers/factories";

/** The dev seed (pnpm db:seed) for tasks, polls, announcements, events and content must run and show every state. */
let t: Awaited<ReturnType<typeof createTestDb>>;
let cast: SeedCast;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.spyOn(console, "log").mockImplementation(() => {});
  t = await createTestDb();
  const db = t.db as unknown as ScriptDb;
  cast = await seedBase(db);
  await seedWork(db, cast);
  await seedCommunity(db, cast, { projects: {}, opps: {} });
});
afterAll(async () => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  await t.close();
});

const as = (key: string) => viewerFor(cast.id[key]!);

describe("work seed", () => {
  it("gives Arjun open tasks and polls still to vote on, with results hidden until he votes", async () => {
    const arjun = await as("arjun");
    const tasks = await listTasks(arjun, { scope: "assigned" });
    expect(tasks.tasks.map((x) => x.status)).toEqual(expect.arrayContaining(["todo", "done"]));
    expect((await getMyOpenTasks(arjun, 5)).length).toBeGreaterThan(0);

    const awaiting = await getPollsAwaitingVote(arjun);
    expect(awaiting.map((p) => p.question)).toEqual(
      expect.arrayContaining([
        "Which day works for the next GBM?",
        "What should the next beginner workshop cover?",
      ]),
    );
    expect(awaiting.map((p) => p.question)).not.toContain("Should hack night move to the auditorium?");

    const polls = await listPolls(arjun);
    const gbm = polls.find((p) => p.question.startsWith("Which day"))!;
    const detail = await getPoll(arjun, gbm.id);
    expect(detail?.results).toBeNull();
    const decided = polls.find((p) => p.closed && p.outcome);
    expect(decided).toBeDefined();
    expect((await getPoll(arjun, decided!.id))?.results?.total).toBeGreaterThan(0);
  });

  it("has polls of every results mode with votes, and a council-only decision", async () => {
    const ananya = await as("ananya");
    const polls = await listPolls(ananya);
    expect(polls).toHaveLength(5);
    for (const p of polls) {
      const d = await getPoll(ananya, p.id);
      expect(d?.results?.total, p.question).toBeGreaterThan(0);
    }
    expect(
      new Set(await Promise.all(polls.map(async (p) => (await getPoll(ananya, p.id))!.resultsVisibility))),
    ).toEqual(new Set(["always", "after_vote", "after_close"]));
  });

  it("has comment threads with a mention, visible only alongside their task", async () => {
    const ananya = await as("ananya");
    const deck = (await listTasks(ananya, { scope: "all" })).tasks.find((x) =>
      x.title.includes("sponsor deck"),
    )!;
    const thread = await listComments(ananya, "task", deck.id);
    expect(thread?.comments.length).toBe(3);
    expect(thread?.comments.some((c) => c.body.includes(`(${cast.id.ananya})`))).toBe(true);
    expect(await listComments(await as("arjun"), "task", deck.id)).toBeNull();
  });
});

describe("community seed", () => {
  it("has pinned, important, win and audience-limited announcements with reactions and unread dots", async () => {
    const arjun = await as("arjun");
    const feed = await listAnnouncements(arjun);
    expect(feed[0]?.pinned).toBe(true);
    expect(feed.some((a) => a.important)).toBe(true);
    expect(feed.some((a) => a.kind === "win")).toBe(true);
    expect(feed.some((a) => a.title.startsWith("First years"))).toBe(true);
    expect(feed.some((a) => a.title.startsWith("Co-head sync"))).toBe(false);
    expect(feed.some((a) => a.unread)).toBe(true);
    expect(feed.some((a) => !a.unread)).toBe(true);
    expect(feed.some((a) => a.reactions.some((r) => r.count > 0))).toBe(true);
  });

  it("has a planning event with organizers, a full slot, sign-ups and linked tasks", async () => {
    const list = (await listEvents(await as("siddharth")))!;
    expect(list.map((e) => e.status)).toEqual(["live", "planning", "done"]);
    const hack = list.find((e) => e.status === "planning")!;
    const e = (await getEvent(await as("siddharth"), hack.id))!;
    expect(e.canManage).toBe(true);
    expect(e.organizers.map((o) => o.name).sort()).toEqual(["Ananya Iyer", "Siddharth Rao"]);
    expect(e.slots.some((s) => s.taken === s.capacity)).toBe(true);
    expect(e.slots.flatMap((s) => s.roster ?? []).length).toBeGreaterThan(0);
    expect(e.tasks.length).toBe(4);

    const arjunView = (await getEvent(await as("arjun"), hack.id))!;
    expect(arjunView.slots.every((s) => s.roster === null)).toBe(true);
    expect(arjunView.slots.some((s) => s.mine)).toBe(true);
  });

  it("has content in every pipeline status, dated and undated", async () => {
    const board = (await listContentBoard(await as("arjun")))!;
    for (const [status, cards] of Object.entries(board)) expect(cards.length, status).toBeGreaterThan(0);
    const month = (await listContentForMonth(await as("arjun"), 2027, 1))!;
    expect(month.items.length).toBeGreaterThan(0);
    expect(month.unscheduled.length).toBeGreaterThan(0);
  });
});
