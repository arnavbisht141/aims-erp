import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { castVote, closePoll, createPoll, deletePoll } from "@/server/actions/polls";
import { getPoll, getPollsAwaitingVote, listPolls } from "@/server/data/polls";
import { db } from "@/server/db";
import { auditLog, notifications, pollOptions, polls, pollVotes } from "@/server/db/schema";
import { createTestDb } from "../helpers/db";
import { createCast, grantRole, viewerFor, type Cast } from "../helpers/factories";
import { actAs } from "../helpers/state";

let t: Awaited<ReturnType<typeof createTestDb>>;
let cast: Cast;

beforeAll(async () => {
  t = await createTestDb();
  cast = await createCast();
});
afterAll(() => t.close());

const HOUR = 3_600_000;

async function makePoll(
  by: { id: string },
  overrides: Partial<{
    resultsVisibility: "always" | "after_vote" | "after_close";
    audience: Parameters<typeof createPoll>[0]["audience"];
    closesAt: string;
  }> = {},
) {
  actAs(await viewerFor(by.id));
  const res = await createPoll({
    question: `Workshop day? ${Math.random()}`,
    options: ["Saturday", "Sunday", " "],
    resultsVisibility: overrides.resultsVisibility ?? "after_vote",
    audience: overrides.audience ?? { kind: "all" },
    closesAt: overrides.closesAt,
  });
  if (!res.ok) throw new Error(res.error.message);
  const options = await db
    .select()
    .from(pollOptions)
    .where(eq(pollOptions.pollId, res.data.id))
    .orderBy(pollOptions.position);
  return { id: res.data.id, options };
}

async function voteAs(member: { id: string }, pollId: string, optionId: string) {
  actAs(await viewerFor(member.id));
  return castVote({ pollId, optionId });
}

describe("creating polls", () => {
  it("needs poll.create: council yes, a 1st year no, a poll manager yes", async () => {
    actAs(await viewerFor(cast.firstYear.id));
    const denied = await createPoll({ question: "Pizza?", options: ["Yes", "No"] });
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.error.code).toBe("forbidden");

    await grantRole(cast.firstYear2.id, "poll_manager");
    const pm = await makePoll(cast.firstYear2);
    expect(pm.options.map((o) => o.label)).toEqual(["Saturday", "Sunday"]);
  });

  it("rejects fewer than two options and case-insensitive duplicates with the prototype copy", async () => {
    actAs(await viewerFor(cast.council.id));
    const one = await createPoll({ question: "Q", options: ["Only", "  "] });
    expect(!one.ok && one.error.fieldErrors?.options).toEqual(["Add at least two options."]);
    const dupes = await createPoll({ question: "Q", options: ["Pizza", "pizza "] });
    expect(!dupes.ok && dupes.error.fieldErrors?.options).toEqual(["Each option needs to be different."]);
  });

  it("notifies the audience (not the creator) that a poll is open", async () => {
    const p = await makePoll(cast.council, { audience: { kind: "tiers", tiers: ["core"] } });
    const rows = await db
      .select({ recipientId: notifications.recipientId })
      .from(notifications)
      .where(and(eq(notifications.type, "poll.open"), eq(notifications.entityId, p.id)));
    const ids = rows.map((r) => r.recipientId);
    expect(ids).toContain(cast.core.id);
    expect(ids).toContain(cast.techAdmin.id); // a core-tier tech admin is in a core audience
    expect(ids).not.toContain(cast.council.id);
    expect(ids).not.toContain(cast.firstYear.id);
  });
});

describe("voting is single-choice and final (docs/modules/07 acceptance)", () => {
  it("a second vote by the same member fails at the DB level, even bypassing the action", async () => {
    const p = await makePoll(cast.council);
    const [a, b] = p.options;
    await db.insert(pollVotes).values({ pollId: p.id, optionId: a!.id, memberId: cast.core.id });
    await expect(
      db.insert(pollVotes).values({ pollId: p.id, optionId: b!.id, memberId: cast.core.id }),
    ).rejects.toThrow();
  });

  it("the DB rejects a vote for another poll's option (composite FK)", async () => {
    const p1 = await makePoll(cast.council);
    const p2 = await makePoll(cast.council);
    await expect(
      db.insert(pollVotes).values({ pollId: p1.id, optionId: p2.options[0]!.id, memberId: cast.core.id }),
    ).rejects.toThrow();
  });

  it("the action rejects a second vote, a foreign option and a closed poll", async () => {
    const p = await makePoll(cast.council);
    const other = await makePoll(cast.council);
    expect((await voteAs(cast.firstYear, p.id, p.options[0]!.id)).ok).toBe(true);
    const again = await voteAs(cast.firstYear, p.id, p.options[1]!.id);
    expect(!again.ok && again.error.code).toBe("conflict");
    const foreign = await voteAs(cast.core, p.id, other.options[0]!.id);
    expect(!foreign.ok && foreign.error.code).toBe("validation");

    actAs(await viewerFor(cast.council.id));
    expect((await closePoll({ pollId: p.id })).ok).toBe(true);
    const late = await voteAs(cast.core, p.id, p.options[0]!.id);
    expect(!late.ok && late.error.code).toBe("conflict");
  });

  it("a poll past closesAt counts as closed without a cron", async () => {
    const p = await makePoll(cast.council);
    await db
      .update(polls)
      .set({ closesAt: new Date(Date.now() - HOUR) })
      .where(eq(polls.id, p.id));
    const res = await voteAs(cast.core, p.id, p.options[0]!.id);
    expect(!res.ok && res.error.code).toBe("conflict");
    const detail = await getPoll(await viewerFor(cast.firstYear.id), p.id);
    expect(detail?.closed).toBe(true);
    expect(detail?.results).not.toBeNull(); // closed polls show results to all
  });

  it("people outside the audience can't vote (and alumni sit out 'everyone' polls)", async () => {
    const p = await makePoll(cast.council, { audience: { kind: "years", years: [1] } });
    const council = await voteAs(cast.council, p.id, p.options[0]!.id);
    expect(!council.ok && council.error.code).toBe("forbidden");
    expect((await voteAs(cast.firstYear, p.id, p.options[0]!.id)).ok).toBe(true);

    const all = await makePoll(cast.council);
    const alumni = await voteAs(cast.alumni, all.id, all.options[0]!.id);
    expect(!alumni.ok && alumni.error.code).toBe("forbidden");
  });
});

describe("results visibility (docs/03 §5.5 privacy)", () => {
  it("a 1st year who hasn't voted on an after_vote poll receives no counts", async () => {
    const p = await makePoll(cast.council, { resultsVisibility: "after_vote" });
    await voteAs(cast.core, p.id, p.options[0]!.id);
    const before = await getPoll(await viewerFor(cast.firstYear.id), p.id);
    expect(before?.results).toBeNull();
    expect(before?.participation).toBeNull();
    expect(before?.hiddenReason).toBe("vote_first");
    const raw = JSON.stringify(before);
    expect(raw).not.toMatch(/"count"|"percent"|"total"/);

    await voteAs(cast.firstYear, p.id, p.options[1]!.id);
    const after = await getPoll(await viewerFor(cast.firstYear.id), p.id);
    expect(after?.myChoice).toBe(p.options[1]!.id);
    expect(after?.results?.total).toBe(2);
    expect(after?.results?.options.map((o) => o.percent)).toEqual([50, 50]);
    expect(after?.results?.leadingIds).toHaveLength(2);
  });

  it("after_close hides counts from voters until the poll closes, then shows everyone", async () => {
    const p = await makePoll(cast.council, { resultsVisibility: "after_close" });
    await voteAs(cast.firstYear, p.id, p.options[0]!.id);
    const voter = await getPoll(await viewerFor(cast.firstYear.id), p.id);
    expect(voter?.results).toBeNull();
    expect(voter?.hiddenReason).toBe("after_close");

    // The creator and live-results holders (honorable) always see live counts.
    expect((await getPoll(await viewerFor(cast.council.id), p.id))?.results?.total).toBe(1);
    expect((await getPoll(await viewerFor(cast.honorable.id), p.id))?.results?.total).toBe(1);
    // Core can't (no live-results permission, not the creator).
    expect((await getPoll(await viewerFor(cast.core.id), p.id))?.results).toBeNull();

    actAs(await viewerFor(cast.council.id));
    await closePoll({ pollId: p.id, outcome: "Saturday it is." });
    const closed = await getPoll(await viewerFor(cast.core.id), p.id);
    expect(closed?.results?.total).toBe(1);
    expect(closed?.outcome).toBe("Saturday it is.");
  });

  it("'always' polls show counts before voting", async () => {
    const p = await makePoll(cast.council, { resultsVisibility: "always" });
    expect((await getPoll(await viewerFor(cast.firstYear.id), p.id))?.results?.total).toBe(0);
  });

  it("ballots are never exposed: only counts plus the viewer's own choice", async () => {
    const p = await makePoll(cast.council, { resultsVisibility: "always" });
    await voteAs(cast.core, p.id, p.options[0]!.id);
    for (const who of [cast.firstYear, cast.council, cast.honorable, cast.techAdmin]) {
      const raw = JSON.stringify(await getPoll(await viewerFor(who.id), p.id));
      expect(raw).not.toContain(cast.core.id);
    }
  });

  it("participation ('31 of 180 voted') is for managers only", async () => {
    const p = await makePoll(cast.council, { audience: { kind: "tiers", tiers: ["member"] } });
    await voteAs(cast.firstYear, p.id, p.options[0]!.id);
    const mgr = await getPoll(await viewerFor(cast.council.id), p.id);
    // 1st years in the cast: Arjun, Sara, Meher (+ the poll_manager grant doesn't change tier).
    expect(mgr?.participation).toEqual({ voted: 1, eligible: 3 });
    expect((await getPoll(await viewerFor(cast.firstYear.id), p.id))?.participation).toBeNull();
  });
});

describe("visibility, lists and closing", () => {
  it("a tier-only poll is hidden from other tiers but visible to seniors and the tech admin", async () => {
    const p = await makePoll(cast.council, { audience: { kind: "tiers", tiers: ["core"] } });
    expect(await getPoll(await viewerFor(cast.firstYear.id), p.id)).toBeNull();
    expect((await listPolls(await viewerFor(cast.firstYear.id))).map((x) => x.id)).not.toContain(p.id);
    expect(await getPoll(await viewerFor(cast.core.id), p.id)).not.toBeNull();
    expect(await getPoll(await viewerFor(cast.honorable.id), p.id)).not.toBeNull();
    expect(await getPoll(await viewerFor(cast.techAdmin.id), p.id)).not.toBeNull();
  });

  it("lists open polls first with a voted flag; home shows polls awaiting your vote", async () => {
    const voted = await makePoll(cast.council);
    const waiting = await makePoll(cast.council);
    await voteAs(cast.core, voted.id, voted.options[0]!.id);
    const list = await listPolls(await viewerFor(cast.core.id));
    const firstClosed = list.findIndex((x) => x.closed);
    const lastOpen = list.map((x) => x.closed).lastIndexOf(false);
    expect(firstClosed === -1 || lastOpen < firstClosed).toBe(true);
    expect(list.find((x) => x.id === voted.id)?.voted).toBe(true);
    expect(list.find((x) => x.id === waiting.id)?.voted).toBe(false);

    const awaiting = (await getPollsAwaitingVote(await viewerFor(cast.core.id))).map((x) => x.id);
    expect(awaiting).toContain(waiting.id);
    expect(awaiting).not.toContain(voted.id);
    expect((await getPollsAwaitingVote(await viewerFor(cast.alumni.id))).map((x) => x.id)).not.toContain(
      waiting.id,
    );
  });

  it("only the creator or poll.manage_any can close; closing notifies voters once", async () => {
    const p = await makePoll(cast.council);
    await voteAs(cast.core, p.id, p.options[0]!.id);
    actAs(await viewerFor(cast.core.id));
    const denied = await closePoll({ pollId: p.id });
    expect(!denied.ok && denied.error.code).toBe("forbidden");

    actAs(await viewerFor(cast.council.id));
    expect((await closePoll({ pollId: p.id, outcome: "Going with Saturday" })).ok).toBe(true);
    expect((await closePoll({ pollId: p.id, outcome: "Saturday, 10am" })).ok).toBe(true); // edit the outcome later
    const notes = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.type, "poll.closed"), eq(notifications.entityId, p.id)));
    expect(notes.map((n) => n.recipientId)).toEqual([cast.core.id]);
    expect((await getPoll(await viewerFor(cast.core.id), p.id))?.outcome).toBe("Saturday, 10am");
  });

  it("deleting a poll is audited", async () => {
    const p = await makePoll(cast.council);
    actAs(await viewerFor(cast.council.id));
    expect((await deletePoll({ pollId: p.id })).ok).toBe(true);
    const [row] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "poll.delete"), eq(auditLog.entityId, p.id)));
    expect(row).toBeDefined();
  });
});
