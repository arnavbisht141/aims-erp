import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { istDateString } from "@/lib/dates";
import { getHomeFeed, sortNeedsYou, type NeedsYouItem } from "@/server/data/home";
import { db } from "@/server/db";
import { accessRequests, pollOptions, polls, pollVotes, tasks } from "@/server/db/schema";
import { createTestDb } from "../helpers/db";
import { createCast, viewerFor, type Cast } from "../helpers/factories";

/**
 * Home composes per-module helpers (docs/08 §6). These tests check the composition: who sees what,
 * that "Needs you" only holds the viewer's own items, and that "Run the society" stays hidden for
 * people who don't run anything.
 */
let t: Awaited<ReturnType<typeof createTestDb>>;
let cast: Cast;
let pollId: string;
let optionId: string;
const now = new Date();
const DAY = 86_400_000;

beforeAll(async () => {
  t = await createTestDb();
  cast = await createCast();
  const [poll] = await db
    .insert(polls)
    .values({
      question: "Pizza or biryani for the GBM?",
      audience: { kind: "all" },
      createdBy: cast.council.id,
    })
    .returning();
  pollId = poll!.id;
  const [opt] = await db
    .insert(pollOptions)
    .values([
      { pollId, label: "Pizza", position: 0 },
      { pollId, label: "Biryani", position: 1 },
    ])
    .returning();
  optionId = opt!.id;
  await db.insert(tasks).values([
    {
      title: "Book the seminar hall",
      assigneeId: cast.firstYear.id,
      createdBy: cast.core.id,
      dueDate: istDateString(new Date(now.getTime() + DAY)),
    },
    {
      title: "Someone else's task",
      assigneeId: cast.firstYear2.id,
      createdBy: cast.core.id,
      dueDate: istDateString(new Date(now.getTime() + DAY)),
    },
    {
      title: "Far-off task",
      assigneeId: cast.firstYear.id,
      createdBy: cast.core.id,
      dueDate: istDateString(new Date(now.getTime() + 30 * DAY)),
    },
  ]);
  await db.insert(accessRequests).values({ email: "new.person@example.com", name: "New Person" });
});
afterAll(() => t.close());

describe("home feed", () => {
  it("shows a 1st year only their own pressing items, most urgent first", async () => {
    const feed = await getHomeFeed(await viewerFor(cast.firstYear.id, now), now);
    const titles = feed.needsYou.map((i) => ("title" in i ? i.title : ""));
    expect(titles).toContain("Book the seminar hall");
    expect(titles).toContain("Pizza or biryani for the GBM?");
    expect(titles).not.toContain("Someone else's task");
    // Due within a week only; the rest lives in /tasks.
    expect(titles).not.toContain("Far-off task");
    // The task is due tomorrow; the poll has no deadline, so it sorts after.
    expect(feed.needsYou[0]?.kind).toBe("task");
  });

  it("hides 'Run the society' from people who don't run anything", async () => {
    const feed = await getHomeFeed(await viewerFor(cast.firstYear.id, now), now);
    expect(feed.canSeeSociety).toBe(false);
    expect(feed.society).toEqual([]);
  });

  it("shows council their queues and tech admins the access requests", async () => {
    const council = await getHomeFeed(await viewerFor(cast.council.id, now), now);
    expect(council.canSeeSociety).toBe(true);
    expect(council.society.find((i) => i.key === "access")).toBeUndefined();

    const admin = await getHomeFeed(await viewerFor(cast.techAdmin.id, now), now);
    expect(admin.society.find((i) => i.key === "access")?.count).toBe(1);
  });

  it("drops a poll from 'Needs you' once you've voted", async () => {
    await db.insert(pollVotes).values({ pollId, optionId, memberId: cast.firstYear.id });
    const feed = await getHomeFeed(await viewerFor(cast.firstYear.id, now), now);
    expect(feed.needsYou.some((i) => i.kind === "vote")).toBe(false);
  });
});

describe("sortNeedsYou", () => {
  it("orders by due date, then by how much the item blocks other people", () => {
    const at = (d: number) => new Date(Date.UTC(2027, 0, d));
    const items: NeedsYouItem[] = [
      { kind: "task", key: "t", id: "t", title: "t", status: "todo", due: at(3) },
      { kind: "vote", key: "v", id: "v", title: "v", due: null },
      { kind: "join_request", key: "j", projectSlug: "p", projectTitle: "P", memberName: "M", due: null },
      { kind: "deadline", key: "d", id: "d", title: "d", organisation: "o", due: at(2) },
    ];
    expect(sortNeedsYou(items).map((i) => i.key)).toEqual(["d", "t", "j", "v"]);
  });
});
