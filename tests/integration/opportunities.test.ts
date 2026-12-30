import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { istDateString } from "@/lib/dates";
import {
  checkOpportunityLink,
  createOpportunity,
  reportOpportunity,
  setApplicationStatus,
  setOpportunityHidden,
  setOpportunitySaved,
  shareWin,
  updateOpportunity,
} from "@/server/actions/opportunities";
import {
  canViewOpportunityById,
  getNewOpportunities,
  getOpportunity,
  getSavedClosingSoon,
  listOpportunities,
} from "@/server/data/opportunities";
import { db } from "@/server/db";
import { announcements, auditLog, memberBadges, opportunities } from "@/server/db/schema";
import { createTestDb } from "../helpers/db";
import { NOW, createCast, createMember, grantRole, viewerFor, type Cast } from "../helpers/factories";
import { actAs } from "../helpers/state";

// Never fetch real pages from tests.
vi.mock("@/server/services/link-preview", () => ({ fetchLinkPreview: vi.fn(async () => null) }));

const DAY = 86_400_000;
const inDays = (n: number) => istDateString(new Date(Date.now() + n * DAY));

let t: Awaited<ReturnType<typeof createTestDb>>;
let cast: Cast;

beforeAll(async () => {
  // Freeze "today" so deadlines, tiers and the 60-day window are deterministic.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  t = await createTestDb();
  cast = await createCast();
});
afterAll(async () => {
  vi.useRealTimers();
  await t.close();
});

type PostInput = Parameters<typeof createOpportunity>[0];

async function post(as: { id: string }, overrides: Partial<PostInput> = {}): Promise<string> {
  actAs(await viewerFor(as.id));
  const res = await createOpportunity({
    link: `https://example.com/roles/${randomUUID()}`,
    title: "ML research intern",
    organisation: "Example Labs",
    type: "internship",
    ...overrides,
  });
  if (!res.ok) throw new Error(JSON.stringify(res.error));
  return res.data.id;
}

async function listIds(who: { id: string }, filters: Parameters<typeof listOpportunities>[1] = {}) {
  const { items } = await listOpportunities(await viewerFor(who.id), filters);
  return items.map((o) => o.id);
}

describe("posting and moderation (module 04 acceptance)", () => {
  it("a 1st year can post; a council member can hide it; hidden posts disappear for everyone else", async () => {
    const id = await post(cast.firstYear, { title: "Too good to be true internship" });
    for (const who of [cast.firstYear2, cast.core, cast.honorable, cast.alumni]) {
      expect(await listIds(who)).toContain(id);
      expect(await canViewOpportunityById(await viewerFor(who.id), id)).toBe(true);
    }

    actAs(await viewerFor(cast.council.id));
    expect(await setOpportunityHidden({ id, hidden: true, reason: "Looks like a scam" })).toMatchObject({
      ok: true,
    });

    for (const who of [cast.firstYear2, cast.core, cast.honorable, cast.alumni]) {
      const v = await viewerFor(who.id);
      expect(await listIds(who)).not.toContain(id);
      expect(await getOpportunity(v, id)).toBeNull();
      expect(await canViewOpportunityById(v, id)).toBe(false);
    }

    // The poster still sees it, marked hidden, with the reason.
    const mine = (await listOpportunities(await viewerFor(cast.firstYear.id))).items.find((o) => o.id === id);
    expect(mine?.hidden).toBe(true);
    expect((await getOpportunity(await viewerFor(cast.firstYear.id), id))?.hiddenReason).toBe(
      "Looks like a scam",
    );

    // Moderators find it under the Hidden filter, and the change is audited.
    expect(await listIds(cast.council)).not.toContain(id);
    expect(await listIds(cast.council, { hidden: true })).toContain(id);
    const logs = await db.select().from(auditLog).where(eq(auditLog.entityId, id));
    expect(logs.map((l) => l.action)).toContain("opportunity.hide");

    actAs(await viewerFor(cast.council.id));
    expect((await setOpportunityHidden({ id, hidden: false })).ok).toBe(true);
    expect(await listIds(cast.firstYear2)).toContain(id);
  });

  it("only moderators can hide (council or the opportunity curator role)", async () => {
    const id = await post(cast.firstYear2);
    for (const who of [cast.firstYear, cast.core, cast.honorable]) {
      actAs(await viewerFor(who.id));
      expect(await setOpportunityHidden({ id, hidden: true })).toMatchObject({
        ok: false,
        error: { code: "forbidden" },
      });
    }
    const curator = await createMember({ name: "Opp Curator", tier: "member" });
    await grantRole(curator.id, "opportunity_curator");
    actAs(await viewerFor(curator.id));
    expect((await setOpportunityHidden({ id, hidden: true })).ok).toBe(true);
  });

  it("the poster or a moderator can edit; moderator edits are audited", async () => {
    const id = await post(cast.firstYear);
    const input = {
      id,
      link: "https://example.com/edited",
      title: "Edited title",
      organisation: "Example",
      type: "research" as const,
    };
    actAs(await viewerFor(cast.firstYear2.id));
    expect(await updateOpportunity(input)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    actAs(await viewerFor(cast.firstYear.id));
    expect((await updateOpportunity(input)).ok).toBe(true);
    actAs(await viewerFor(cast.council.id));
    expect((await updateOpportunity({ ...input, title: "Moderated title" })).ok).toBe(true);
    const logs = await db.select().from(auditLog).where(eq(auditLog.entityId, id));
    expect(logs.map((l) => l.action)).toContain("opportunity.moderate_edit");
  });

  it("refuses a deadline that has already passed, with a friendly message", async () => {
    actAs(await viewerFor(cast.firstYear.id));
    const res = await createOpportunity({
      link: "https://example.com/old",
      title: "Old",
      organisation: "X",
      type: "event",
      deadline: inDays(-2),
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.fieldErrors?.deadline?.[0]).toMatch(/passed/);
  });

  it("expired posts drop out of the default list but stay findable with 'Show closed'", async () => {
    const [old] = await db
      .insert(opportunities)
      .values({
        title: "Closed hackathon",
        organisation: "Devfolio",
        type: "hackathon",
        link: "https://example.com/closed",
        deadline: new Date(Date.now() - 3 * DAY),
        postedBy: cast.core.id,
      })
      .returning({ id: opportunities.id });
    expect(await listIds(cast.firstYear)).not.toContain(old!.id);
    const { items } = await listOpportunities(await viewerFor(cast.firstYear.id), { expired: true });
    const found = items.find((o) => o.id === old!.id);
    expect(found?.expired).toBe(true);
    // Open ones come first, closed ones after.
    expect(items.findIndex((o) => o.expired)).toBeGreaterThan(items.findIndex((o) => !o.expired));
  });

  it("sorts open posts by closing soonest, rolling ones after dated ones", async () => {
    const later = await post(cast.core, { deadline: inDays(20), title: "Later" });
    const sooner = await post(cast.core, { deadline: inDays(2), title: "Sooner" });
    const rolling = await post(cast.core, { title: "Rolling" });
    const ids = await listIds(cast.firstYear);
    expect(ids.indexOf(sooner)).toBeLessThan(ids.indexOf(later));
    expect(ids.indexOf(later)).toBeLessThan(ids.indexOf(rolling));
    const { closingThisWeek } = await listOpportunities(await viewerFor(cast.firstYear.id));
    expect(closingThisWeek.map((o) => o.id)).toContain(sooner);
    expect(closingThisWeek.map((o) => o.id)).not.toContain(later);
  });

  it("warns about the same link posted in the last 60 days, but never reveals a hidden post", async () => {
    const id = await post(cast.firstYear, { link: "https://example.com/dup-role?utm_source=whatsapp" });
    actAs(await viewerFor(cast.firstYear2.id));
    const res = await checkOpportunityLink({ link: "https://www.example.com/dup-role/" });
    expect(res.ok && res.data.duplicate?.id).toBe(id);

    await db.insert(opportunities).values({
      title: "Ancient",
      organisation: "X",
      type: "job",
      link: "https://example.com/ancient-role",
      createdAt: new Date(Date.now() - 90 * DAY),
    });
    const old = await checkOpportunityLink({ link: "https://example.com/ancient-role" });
    expect(old.ok && old.data.duplicate).toBeNull();

    actAs(await viewerFor(cast.council.id));
    await setOpportunityHidden({ id, hidden: true });
    actAs(await viewerFor(cast.firstYear2.id));
    const hidden = await checkOpportunityLink({ link: "https://example.com/dup-role" });
    expect(hidden.ok && hidden.data.duplicate).toBeNull();
    actAs(await viewerFor(cast.firstYear.id));
    const own = await checkOpportunityLink({ link: "https://example.com/dup-role" });
    expect(own.ok && own.data.duplicate?.id).toBe(id);
  });

  it("awards Scout after five posts that weren't hidden", async () => {
    const scout = await createMember({ name: "Scout Person", tier: "core" });
    for (let i = 0; i < 5; i++) await post(scout);
    const rows = await db
      .select()
      .from(memberBadges)
      .where(and(eq(memberBadges.memberId, scout.id), eq(memberBadges.badgeKey, "scout")));
    expect(rows).toHaveLength(1);
  });
});

describe("application privacy (03 §5.6)", () => {
  let id: string;

  beforeAll(async () => {
    id = await post(cast.core, { title: "Research fellowship", type: "internship" });
    actAs(await viewerFor(cast.firstYear.id));
    await setApplicationStatus({ opportunityId: id, status: "applied" });
    await setApplicationStatus({ opportunityId: id, status: "shortlisted" });
    actAs(await viewerFor(cast.firstYear2.id));
    const res = await setApplicationStatus({ opportunityId: id, status: "selected" });
    expect(res).toMatchObject({ ok: true, data: { promptShare: true } });
  });

  it("the applicant sees their own status; others without the permission see totals only", async () => {
    const own = await getOpportunity(await viewerFor(cast.firstYear.id), id);
    expect(own?.myApplication?.status).toBe("shortlisted");
    expect(own?.applications).toBeNull();
    expect(own?.stats).toEqual({ applied: 2, shortlisted: 1, selected: 1 });

    for (const who of [cast.core /* the poster */, cast.attendanceManager]) {
      const detail = await getOpportunity(await viewerFor(who.id), id);
      expect(detail?.applications).toBeNull();
      expect(detail?.myApplication).toBeNull();
      expect(detail?.stats.applied).toBe(2);
      const raw = JSON.stringify(detail);
      expect(raw).not.toContain(cast.firstYear.name);
      expect(raw).not.toContain(cast.firstYear2.name);
    }
  });

  it("council, honorable (incl. alumni) and the tech admin see who applied, with outcomes", async () => {
    for (const who of [cast.council, cast.honorable, cast.alumni, cast.techAdmin]) {
      const detail = await getOpportunity(await viewerFor(who.id), id);
      expect(detail?.applications?.map((a) => [a.member.id, a.status])).toEqual([
        [cast.firstYear2.id, "selected"],
        [cast.firstYear.id, "shortlisted"],
      ]);
    }
  });

  it("list cards carry only the viewer's own status", async () => {
    const forFirstYear = (await listOpportunities(await viewerFor(cast.firstYear.id))).items.find(
      (o) => o.id === id,
    );
    expect(forFirstYear).toMatchObject({ myStatus: "shortlisted", appliedCount: 2 });
    const forCouncil = (await listOpportunities(await viewerFor(cast.council.id))).items.find(
      (o) => o.id === id,
    );
    expect(forCouncil).toMatchObject({ myStatus: null, appliedCount: 2 });
  });

  it("sharing a win is opt-in: it posts a celebration and awards the badge", async () => {
    expect((await getOpportunity(await viewerFor(cast.firstYear.id), id))?.publicWins).toEqual([]);

    actAs(await viewerFor(cast.firstYear.id));
    expect(await shareWin({ opportunityId: id })).toMatchObject({ ok: false, error: { code: "validation" } });

    actAs(await viewerFor(cast.firstYear2.id));
    const res = await shareWin({ opportunityId: id });
    expect(res).toMatchObject({ ok: true, data: { badge: "got_the_internship" } });
    const [win] = await db.select().from(announcements).where(eq(announcements.authorId, cast.firstYear2.id));
    expect(win).toMatchObject({ kind: "win", audience: { kind: "all" } });
    const badges = await db.select().from(memberBadges).where(eq(memberBadges.memberId, cast.firstYear2.id));
    expect(badges.map((b) => b.badgeKey)).toContain("got_the_internship");
    expect(
      (await getOpportunity(await viewerFor(cast.firstYear.id), id))?.publicWins.map((p) => p.id),
    ).toEqual([cast.firstYear2.id]);

    expect(await shareWin({ opportunityId: id })).toMatchObject({ ok: false, error: { code: "conflict" } });
  });

  it("stop tracking removes your row; hidden posts can't be applied to", async () => {
    actAs(await viewerFor(cast.firstYear.id));
    expect((await setApplicationStatus({ opportunityId: id, status: null })).ok).toBe(true);
    expect((await getOpportunity(await viewerFor(cast.firstYear.id), id))?.myApplication).toBeNull();

    const hiddenId = await post(cast.council);
    actAs(await viewerFor(cast.council.id));
    await setOpportunityHidden({ id: hiddenId, hidden: true });
    actAs(await viewerFor(cast.firstYear.id));
    expect(await setApplicationStatus({ opportunityId: hiddenId, status: "applied" })).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
  });
});

describe("saves, reports and Home helpers", () => {
  it("saved posts closing within 7 days show up on Home; unsaving removes them", async () => {
    const soon = await post(cast.core, { deadline: inDays(2) });
    const later = await post(cast.core, { deadline: inDays(10) });
    actAs(await viewerFor(cast.firstYear.id));
    await setOpportunitySaved({ id: soon, saved: true });
    await setOpportunitySaved({ id: later, saved: true });
    const v = await viewerFor(cast.firstYear.id);
    expect((await getSavedClosingSoon(v)).map((o) => o.id)).toEqual(expect.arrayContaining([soon]));
    expect((await getSavedClosingSoon(v)).map((o) => o.id)).not.toContain(later);
    expect(await listIds(cast.firstYear, { saved: true })).toEqual(expect.arrayContaining([soon, later]));
    await setOpportunitySaved({ id: soon, saved: false });
    expect((await getSavedClosingSoon(v)).map((o) => o.id)).not.toContain(soon);
  });

  it("new opportunities on Home skip your own, hidden and closed posts", async () => {
    const mine = await post(cast.firstYear2, { title: "Mine" });
    const theirs = await post(cast.core, { title: "Theirs" });
    const ids = (await getNewOpportunities(await viewerFor(cast.firstYear2.id), 50)).map((o) => o.id);
    expect(ids).toContain(theirs);
    expect(ids).not.toContain(mine);
  });

  it("reports: not on your own post; moderators see them, nobody else does", async () => {
    const id = await post(cast.firstYear);
    actAs(await viewerFor(cast.firstYear.id));
    expect(await reportOpportunity({ id, reason: "spam" })).toMatchObject({
      ok: false,
      error: { code: "validation" },
    });

    actAs(await viewerFor(cast.firstYear2.id));
    expect((await reportOpportunity({ id, reason: "spam" })).ok).toBe(true);
    expect((await reportOpportunity({ id, reason: "expired" })).ok).toBe(true); // updates, doesn't double count

    expect((await getOpportunity(await viewerFor(cast.council.id), id))?.reports).toEqual([
      { reason: "expired", count: 1 },
    ]);
    expect((await getOpportunity(await viewerFor(cast.firstYear2.id), id))?.myReport).toBe("expired");
    expect((await getOpportunity(await viewerFor(cast.core.id), id))?.reports).toBeNull();
    const card = (await listOpportunities(await viewerFor(cast.core.id))).items.find((o) => o.id === id);
    expect(card?.reportCount).toBeNull();
    const { moderation } = await listOpportunities(await viewerFor(cast.council.id), { reported: true });
    expect(moderation?.reported).toBeGreaterThanOrEqual(1);
  });
});

describe("filters", () => {
  it("'for my year' respects eligible years (empty = everyone)", async () => {
    const seniors = await post(cast.core, { eligibleYears: [3, 4], title: "Seniors only" });
    const open = await post(cast.core, { title: "Open to all" });
    expect(await listIds(cast.firstYear, { eligible: true })).not.toContain(seniors);
    expect(await listIds(cast.firstYear, { eligible: true })).toContain(open);
    expect(await listIds(cast.council, { eligible: true })).toEqual(expect.arrayContaining([seniors, open]));
  });

  it("type, tag (any case) and text search combine", async () => {
    const id = await post(cast.core, {
      type: "hackathon",
      tags: ["GenAI", "Web"],
      organisation: "Smart India",
      title: "SIH 2027",
    });
    expect(await listIds(cast.firstYear, { type: "hackathon", tag: "genai" })).toContain(id);
    expect(await listIds(cast.firstYear, { type: "internship", tag: "genai" })).not.toContain(id);
    expect(await listIds(cast.firstYear, { q: "smart india" })).toContain(id);
    const { popularTags } = await listOpportunities(await viewerFor(cast.firstYear.id));
    expect(popularTags).toEqual(expect.arrayContaining(["GenAI"]));
  });
});
