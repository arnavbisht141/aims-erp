import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { pollOptions, polls, pollVotes } from "@/server/db/schema";
import { isUniqueViolation } from "@/server/errors";
import { createTestDb } from "../helpers/db";
import { createCast, type Cast } from "../helpers/factories";
import type { Db } from "@/server/db";

let t: Awaited<ReturnType<typeof createTestDb>>;
let db: Db;
let cast: Cast;

beforeAll(async () => {
  t = await createTestDb();
  db = t.db;
  cast = await createCast();
});
afterAll(() => t.close());

describe("schema constraints that carry business rules", () => {
  it("allows one vote per member per poll (docs/modules/07)", async () => {
    const [poll] = await db
      .insert(polls)
      .values({ question: "Q?", audience: { kind: "all" } })
      .returning();
    const opts = await db
      .insert(pollOptions)
      .values([
        { pollId: poll!.id, label: "A", position: 0 },
        { pollId: poll!.id, label: "B", position: 1 },
      ])
      .returning();
    await db
      .insert(pollVotes)
      .values({ pollId: poll!.id, optionId: opts[0]!.id, memberId: cast.firstYear.id });
    await expect(
      db.insert(pollVotes).values({ pollId: poll!.id, optionId: opts[1]!.id, memberId: cast.firstYear.id }),
    ).rejects.toSatisfy((e: unknown) => isUniqueViolation(e));
  });

  it("rejects a vote for an option from another poll", async () => {
    const [p1] = await db
      .insert(polls)
      .values({ question: "1", audience: { kind: "all" } })
      .returning();
    const [p2] = await db
      .insert(polls)
      .values({ question: "2", audience: { kind: "all" } })
      .returning();
    const [o2] = await db.insert(pollOptions).values({ pollId: p2!.id, label: "X", position: 0 }).returning();
    await expect(
      db.insert(pollVotes).values({ pollId: p1!.id, optionId: o2!.id, memberId: cast.core.id }),
    ).rejects.toThrow();
    const votes = await db.select().from(pollVotes).where(eq(pollVotes.pollId, p1!.id));
    expect(votes).toHaveLength(0);
  });

  it("rejects duplicate poll options case-insensitively", async () => {
    const [p] = await db
      .insert(polls)
      .values({ question: "dup", audience: { kind: "all" } })
      .returning();
    await db.insert(pollOptions).values({ pollId: p!.id, label: "Yes", position: 0 });
    await expect(
      db.insert(pollOptions).values({ pollId: p!.id, label: "yes", position: 1 }),
    ).rejects.toThrow();
  });
});
