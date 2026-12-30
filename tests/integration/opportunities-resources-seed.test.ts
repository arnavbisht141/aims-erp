import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getMyLearningSummary, listLearnerProgress } from "@/server/data/learning";
import { getOpportunity, getSavedClosingSoon, listOpportunities } from "@/server/data/opportunities";
import { getResourceReviewCount, listResources } from "@/server/data/resources";
import type { ScriptDb } from "../../scripts/lib/db";
import { seedBase, type SeedCast } from "../../scripts/seed/base";
import { seedOpportunities } from "../../scripts/seed/opportunities";
import { seedResources } from "../../scripts/seed/resources";
import { createTestDb } from "../helpers/db";
import { NOW, viewerFor } from "../helpers/factories";

/** The dev seed (pnpm db:seed) must keep working against the current schema and show every state. */
let t: Awaited<ReturnType<typeof createTestDb>>;
let cast: SeedCast;
let opps: Record<string, string>;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.spyOn(console, "log").mockImplementation(() => {});
  t = await createTestDb();
  // PGlite and node-postgres drizzle share the query-builder API.
  const db = t.db as unknown as ScriptDb;
  cast = await seedBase(db);
  opps = await seedOpportunities(db, cast);
  await seedResources(db, cast);
});
afterAll(async () => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  await t.close();
});

const as = (key: string) => viewerFor(cast.id[key]!);

describe("opportunities seed", () => {
  it("covers closing this week, later, rolling and closed, with the scam post hidden", async () => {
    const board = await listOpportunities(await as("arjun"));
    const ids = board.items.map((o) => o.id);
    expect(board.closingThisWeek.map((o) => o.id)).toEqual(
      expect.arrayContaining([opps.monsoon_hack, opps.diffusion_talk, opps.ml_intern]),
    );
    expect(ids).toEqual(expect.arrayContaining([opps.nlp_fellowship, opps.ds_job, opps.oss_program]));
    expect(ids).not.toContain(opps.survey_scam);
    expect(ids).not.toContain(opps.winter_of_code);
    const closed = await listOpportunities(await as("arjun"), { expired: true });
    expect(closed.items.find((o) => o.id === opps.winter_of_code)?.expired).toBe(true);

    const poster = await getOpportunity(await as("kunal"), opps.survey_scam!);
    expect(poster?.hidden).toBe(true);
    expect(poster?.hiddenReason).toMatch(/scam/);
    expect((await listOpportunities(await as("ananya"))).moderation).toEqual({ reported: 1, hidden: 1 });
  });

  it("has saves, a shared win and an unshared one", async () => {
    expect((await getSavedClosingSoon(await as("arjun"))).map((o) => o.id)).toEqual([
      opps.diffusion_talk,
      opps.monsoon_hack,
    ]);
    const win = await getOpportunity(await as("arjun"), opps.de_intern!);
    expect(win?.publicWins.map((p) => p.id)).toEqual([cast.id.aman]);
    const meher = await getOpportunity(await as("meher"), opps.winter_of_code!);
    expect(meher?.myApplication).toMatchObject({ status: "selected", sharePublicly: false });
  });
});

describe("resources and learning seed", () => {
  it("has a library for every topic, a review queue and a declined suggestion", async () => {
    const library = await listResources(await as("arjun"));
    expect(new Set(library.items.map((r) => r.topic)).size).toBe(8);
    expect(library.mineCount).toBe(1);
    expect(await getResourceReviewCount(await as("ananya"))).toBe(3);
    const kunal = await listResources(await as("kunal"), { view: "mine" });
    expect(kunal.items.find((r) => r.reviewStatus === "declined")?.declineReason).toMatch(/affiliate/);
  });

  it("gives 1st years mixed progress: someone finished, someone who might need a hand", async () => {
    const rows = (await listLearnerProgress(await as("dev")))!;
    const row = (key: string) => rows.find((r) => r.member.id === cast.id[key]);
    expect(row("meher")?.progress.percent).toBe(100);
    expect(row("rohan")).toMatchObject({ stale: true, needsNudge: true });
    expect(row("kunal")?.stale).toBe(true);
    expect(row("aditi")?.needsNudge).toBe(false);
    expect(rows[0]?.needsNudge).toBe(true);

    const arjun = await getMyLearningSummary(await as("arjun"));
    expect(arjun).toMatchObject({ total: 5, completed: 2, percent: 40 });
    expect(arjun.next[0]?.title).toBe("Finish the week 3 quiz");
  });
});
