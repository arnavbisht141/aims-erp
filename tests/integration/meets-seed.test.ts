import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { seedBase, type SeedCast } from "../../scripts/seed/base";
import { seedMeets } from "../../scripts/seed/meets";
import type { ScriptDb } from "../../scripts/lib/db";
import { getAttendanceAdminQueue, getExcuseNudges, getUpNextMeet, listMeets } from "@/server/data/meets";
import { getImportReview, getMyAttendance } from "@/server/data/attendance";
import { db } from "@/server/db";
import { attendanceImports, meets, memberBadges } from "@/server/db/schema";
import { createTestDb } from "../helpers/db";
import { NOW, viewerFor } from "../helpers/factories";

/**
 * `pnpm db:seed` for meets, run against an in-memory database: it must load cleanly and leave each
 * persona with something real to see (Home nudges, the attendance queue, an import to review).
 */

let t: Awaited<ReturnType<typeof createTestDb>>;
let cast: SeedCast;
const id = (key: string) => cast.id[key]!;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  t = await createTestDb();
  const scriptDb = t.db as unknown as ScriptDb;
  cast = await seedBase(scriptDb);
  await seedMeets(scriptDb, cast, {});
});
afterAll(async () => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  await t.close();
});

describe("meets seed", () => {
  it("covers every meet type and status", async () => {
    const all = await db.select({ type: meets.type, status: meets.status }).from(meets);
    expect(new Set(all.map((m) => m.type))).toEqual(
      new Set(["gbm", "workshop", "council", "year_meet", "other"]),
    );
    expect(new Set(all.map((m) => m.status))).toEqual(new Set(["completed", "scheduled", "cancelled"]));
  });

  it("gives Arjun a nudge for the workshop he missed and Home's next meet", async () => {
    const arjun = await viewerFor(id("arjun"));
    expect((await getExcuseNudges(arjun, NOW)).map((n) => n.meetTitle)).toEqual([
      "Workshop: Intro to PyTorch",
    ]);
    expect((await getUpNextMeet(arjun, NOW))?.title).toBe("GBM #4: Mid-year review");
    expect((await getUpNextMeet(await viewerFor(id("ananya")), NOW))?.title).toBe(
      "Council sync: hackathon logistics",
    );
    expect((await getMyAttendance(arjun, NOW)).stats).toMatchObject({
      attended: 4,
      expected: 5,
      percent: 80,
    });
  });

  it("gives the attendance manager a queue: two reasons to review and a meet to finalise", async () => {
    const meher = await viewerFor(id("meher"));
    expect(await getAttendanceAdminQueue(meher, NOW)).toEqual({ pendingExcuses: 2, meetsToFinalize: 1 });
  });

  it("leaves a committed import that matches its records, and an open draft that needs a person", async () => {
    const meher = await viewerFor(id("meher"));
    const [committed] = await db
      .select()
      .from(attendanceImports)
      .where(eq(attendanceImports.status, "committed"));
    const done = await getImportReview(meher, committed!.id, NOW);
    expect(done?.summary.needYou).toBe(0);
    expect(done?.changes).toEqual([]);
    expect(done?.absentees.map((p) => p.name)).toEqual([
      "Arjun Nair",
      "Kunal Mehta",
      "Sara Khan",
      "Shruti Jain",
    ]);

    const [draft] = await db.select().from(attendanceImports).where(eq(attendanceImports.status, "draft"));
    const open = await getImportReview(meher, draft!.id, NOW);
    expect(open?.attention.map((a) => a.name)).toContain("Ritesh");
    expect(open?.matched.find((m) => m.name === "Farhan Ali")).toMatchObject({ extra: true });
    expect(open?.matched.find((m) => m.name === "Pooja R.")).toMatchObject({
      method: "fuzzy",
      member: { name: "Pooja Reddy" },
    });
  });

  it("awards Showed Up to people with five meets attended", async () => {
    const [badge] = await db
      .select()
      .from(memberBadges)
      .where(and(eq(memberBadges.memberId, id("meher")), eq(memberBadges.badgeKey, "showed_up")));
    expect(badge?.level).toBe(5);
  });

  it("keeps the not-yet-onboarded persona free of history", async () => {
    const nia = await viewerFor(id("nia"));
    expect((await getMyAttendance(nia, NOW)).records).toEqual([]);
    expect((await listMeets(nia, { tab: "upcoming", now: NOW })).length).toBeGreaterThan(0);
  });
});
