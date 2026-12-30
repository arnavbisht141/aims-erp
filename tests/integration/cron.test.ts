import { and, eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/services/email", () => ({ sendEmail: vi.fn(async () => "sent") }));

import { GET } from "@/app/api/cron/daily/route";
import { db } from "@/server/db";
import {
  attendanceRecords,
  auditLog,
  collabPosts,
  digestRuns,
  memberBadges,
  memberRoles,
  members,
  meets,
  notificationPrefs,
  notifications,
  opportunities,
  opportunityApplications,
  opportunitySaves,
  settings,
} from "@/server/db/schema";
import { reconcileBadges } from "@/server/services/cron/badges";
import { sendDailyDigests } from "@/server/services/cron/digest";
import {
  closeExpiredCollabPosts,
  flipGraduatedToAlumni,
  pruneOldRows,
  remindExpiringRoles,
  rolloverHeadsUp,
} from "@/server/services/cron/housekeeping";
import { sendOpportunityReminders } from "@/server/services/cron/reminders";
import { sendEmail } from "@/server/services/email";
import { createTestDb } from "../helpers/db";
import { NOW, createCast, createMember, type Cast } from "../helpers/factories";

let t: Awaited<ReturnType<typeof createTestDb>>;
let cast: Cast;
const sendMock = vi.mocked(sendEmail);
const DAY = 86_400_000;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  t = await createTestDb();
  cast = await createCast();
});
beforeEach(() => sendMock.mockClear());
afterEach(() => {
  vi.unstubAllEnvs();
  vi.setSystemTime(NOW);
});
afterAll(async () => {
  vi.useRealTimers();
  await t.close();
});

const notesFor = (memberId: string, type?: string) =>
  db
    .select()
    .from(notifications)
    .where(
      type
        ? and(eq(notifications.recipientId, memberId), eq(notifications.type, type))
        : eq(notifications.recipientId, memberId),
    );

function cronRequest(auth?: string) {
  return new NextRequest("http://localhost/api/cron/daily", { headers: auth ? { authorization: auth } : {} });
}

describe("GET /api/cron/daily", () => {
  it("401s without the secret, or with the wrong one", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret-value");
    expect((await GET(cronRequest())).status).toBe(401);
    expect((await GET(cronRequest("Bearer nope"))).status).toBe(401);
    expect((await GET(cronRequest("s3cret-value"))).status).toBe(401);
  });

  it("is a 500 when CRON_SECRET is missing in production, and still never runs", async () => {
    vi.stubEnv("CRON_SECRET", "");
    vi.stubEnv("NODE_ENV", "production");
    expect((await GET(cronRequest("Bearer "))).status).toBe(500);
    vi.stubEnv("NODE_ENV", "development");
    expect((await GET(cronRequest("Bearer "))).status).toBe(401);
  });

  it("runs every job with the right secret and reports counts", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret-value");
    const res = await GET(cronRequest("Bearer s3cret-value"));
    const body = (await res.json()) as { ok: boolean; jobs: Record<string, { ok: boolean }> };
    expect(res.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(Object.keys(body.jobs)).toEqual([
      "opportunityReminders",
      "collabExpiry",
      "alumni",
      "roleExpiry",
      "rolloverHeadsUp",
      "badges",
      "prune",
      "digest",
    ]);
  });
});

describe("daily digest", () => {
  it("emails unread digest items once per day, honouring opt-outs, and marks them emailed", async () => {
    const m = await createMember({ name: "Digest Reader" });
    const now = new Date(NOW.getTime() + 2 * DAY);
    vi.setSystemTime(now);
    const base = { recipientId: m.id, createdAt: new Date(now.getTime() - 3_600_000) };
    const [a, b, , , , f] = await db
      .insert(notifications)
      .values([
        { ...base, type: "task.assigned", title: "Make the poster", link: "/tasks/1" },
        { ...base, type: "comment.mention", title: "Dev mentioned you" },
        { ...base, type: "badge.earned", title: "You earned a badge" }, // in-app only
        { ...base, type: "task.assigned", title: "Already read", readAt: now },
        { ...base, type: "task.assigned", title: "Too old", createdAt: new Date(now.getTime() - 5 * DAY) },
        { ...base, type: "opportunity.closing", title: "Opted out" },
      ])
      .returning();
    await db
      .insert(notificationPrefs)
      .values({ memberId: m.id, category: "opportunities", emailEnabled: false });

    const first = await sendDailyDigests(now);
    const mine = sendMock.mock.calls.filter(([mail]) => mail.to === m.email);
    expect(mine).toHaveLength(1);
    expect(mine[0]![0].subject).toBe("2 things from AIMS today");
    expect(mine[0]![0].text).toContain("Make the poster");
    expect(first.sent).toBeGreaterThanOrEqual(1);

    const rows = await notesFor(m.id);
    expect(rows.find((r) => r.id === a!.id)?.emailedAt).not.toBeNull();
    expect(rows.find((r) => r.id === b!.id)?.emailedAt).not.toBeNull();
    expect(rows.find((r) => r.id === f!.id)?.emailedAt).toBeNull();

    // Idempotent: a second run the same day sends nothing, even with a new item waiting.
    await db
      .insert(notifications)
      .values({ ...base, type: "task.assigned", title: "Another one", createdAt: now });
    sendMock.mockClear();
    await sendDailyDigests(new Date(now.getTime() + 3_600_000));
    expect(sendMock.mock.calls.filter(([mail]) => mail.to === m.email)).toHaveLength(0);

    // Tomorrow it goes out.
    await sendDailyDigests(new Date(now.getTime() + DAY));
    expect(sendMock.mock.calls.filter(([mail]) => mail.to === m.email)).toHaveLength(1);
  });

  it("releases the day's claim when the send fails, so a re-run can retry", async () => {
    const m = await createMember({ name: "Flaky Inbox" });
    const now = new Date(NOW.getTime() + 10 * DAY);
    await db.insert(notifications).values({
      recipientId: m.id,
      type: "task.assigned",
      title: "Hello",
      createdAt: new Date(now.getTime() - 60_000),
    });
    sendMock.mockImplementation(async (mail) => (mail.to === m.email ? "failed" : "sent"));
    await sendDailyDigests(now);
    expect(await db.select().from(digestRuns).where(eq(digestRuns.memberId, m.id))).toHaveLength(0);
    expect((await notesFor(m.id))[0]?.emailedAt).toBeNull();
    sendMock.mockImplementation(async () => "sent");
    await sendDailyDigests(new Date(now.getTime() + 60_000));
    expect(await db.select().from(digestRuns).where(eq(digestRuns.memberId, m.id))).toHaveLength(1);
  });

  it("sends nothing when email is switched off in settings", async () => {
    await db.insert(settings).values({ key: "emailEnabled", value: false });
    const res = await sendDailyDigests(new Date(NOW.getTime() + 20 * DAY));
    expect(res.sent).toBe(0);
    expect(sendMock).not.toHaveBeenCalled();
    await db.delete(settings).where(eq(settings.key, "emailEnabled"));
  });
});

describe("saved-opportunity reminders", () => {
  it("reminds once at 3 days and once on the last day, skipping people who applied", async () => {
    const deadline = new Date("2027-01-01T18:29:00Z"); // 11:59 pm IST on 1 Jan
    const [opp] = await db
      .insert(opportunities)
      .values({
        title: "Google STEP",
        organisation: "Google",
        type: "internship",
        link: "https://example.com/step",
        deadline,
        postedBy: cast.council.id,
      })
      .returning();
    const [hidden] = await db
      .insert(opportunities)
      .values({
        title: "Hidden",
        organisation: "X",
        type: "job",
        link: "https://example.com/h",
        deadline,
        hiddenAt: NOW,
      })
      .returning();
    await db.insert(opportunitySaves).values([
      { opportunityId: opp!.id, memberId: cast.firstYear.id },
      { opportunityId: opp!.id, memberId: cast.core.id },
      { opportunityId: hidden!.id, memberId: cast.firstYear.id },
    ]);
    await db
      .insert(opportunityApplications)
      .values({ opportunityId: opp!.id, memberId: cast.core.id, status: "applied" });

    await sendOpportunityReminders(NOW); // 30 Dec → 2 days out: the "3 days" stage
    await sendOpportunityReminders(new Date(NOW.getTime() + 3_600_000));
    let mine = await notesFor(cast.firstYear.id, "opportunity.closing");
    expect(mine.map((n) => n.title)).toEqual(["Google STEP closes in 2 days"]);
    expect(await notesFor(cast.core.id, "opportunity.closing")).toHaveLength(0);

    const lastDay = new Date("2027-01-01T03:00:00Z");
    await sendOpportunityReminders(lastDay);
    await sendOpportunityReminders(new Date(lastDay.getTime() + 3_600_000));
    mine = await notesFor(cast.firstYear.id, "opportunity.closing");
    expect(mine.map((n) => n.title).sort()).toEqual([
      "Google STEP closes in 2 days",
      "Google STEP closes today",
    ]);
  });
});

describe("housekeeping", () => {
  it("flips graduated members to alumni, audited as the system, and tells them once", async () => {
    const grad = await createMember({ name: "Fresh Grad", gradYear: 2026, status: "active" });
    expect(await flipGraduatedToAlumni(NOW)).toMatchObject({ flipped: 1 });
    expect(await flipGraduatedToAlumni(NOW)).toMatchObject({ flipped: 0 });
    const [row] = await db.select().from(members).where(eq(members.id, grad.id));
    expect(row?.status).toBe("alumni");
    const [log] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "member.alumni"), eq(auditLog.entityId, grad.id)));
    expect(log?.actorMemberId).toBeNull();
    expect(await notesFor(grad.id, "role.changed")).toHaveLength(1);
  });

  it("reminds holder and granter about a role ending within a week, once", async () => {
    const holder = await createMember({ name: "Short Role" });
    await db.insert(memberRoles).values({
      memberId: holder.id,
      roleKey: "reel_manager",
      grantedBy: cast.council.id,
      expiresAt: new Date(NOW.getTime() + 3 * DAY),
    });
    await remindExpiringRoles(NOW);
    await remindExpiringRoles(new Date(NOW.getTime() + DAY));
    expect((await notesFor(holder.id, "role.changed")).map((n) => n.title)).toEqual([
      "Your Reel manager role ends in 3 days",
    ]);
    expect(
      (await notesFor(cast.council.id, "role.changed")).filter((n) =>
        n.title.startsWith("Short Role's Reel manager"),
      ),
    ).toHaveLength(1);
  });

  it("gives council, tech admins and graduating 4th years a heads-up the week before rollover", async () => {
    expect(await rolloverHeadsUp(NOW)).toEqual({ sent: 0 });
    const weekBefore = new Date("2027-07-27T06:00:00Z");
    const res = await rolloverHeadsUp(weekBefore);
    expect(res.sent).toBeGreaterThanOrEqual(3);
    expect(
      (await notesFor(cast.council.id)).some((n) => n.title.startsWith("The academic year rolls over")),
    ).toBe(true);
    expect(
      (await notesFor(cast.techAdmin.id)).some((n) => n.title.startsWith("The academic year rolls over")),
    ).toBe(true);
    expect((await notesFor(cast.honorable.id)).some((n) => n.title === "You graduate from AIMS soon")).toBe(
      true,
    );
    expect((await notesFor(cast.firstYear.id)).some((n) => n.title.startsWith("The academic year"))).toBe(
      false,
    );
    expect(await rolloverHeadsUp(new Date(weekBefore.getTime() + DAY))).toEqual({ sent: 0 });
  });

  it("closes expired collab posts and prunes notifications older than 90 days", async () => {
    const [post] = await db
      .insert(collabPosts)
      .values({
        authorId: cast.core.id,
        kind: "study_buddy",
        title: "DSA buddy",
        expiresAt: new Date(NOW.getTime() - 1000),
      })
      .returning();
    expect(await closeExpiredCollabPosts(NOW)).toEqual({ closed: 1 });
    expect((await db.select().from(collabPosts).where(eq(collabPosts.id, post!.id)))[0]?.status).toBe(
      "closed",
    );

    const [old] = await db
      .insert(notifications)
      .values({
        recipientId: cast.core.id,
        type: "poll.open",
        title: "Old",
        createdAt: new Date(NOW.getTime() - 91 * DAY),
      })
      .returning();
    const res = await pruneOldRows(NOW);
    expect(res.notifications).toBeGreaterThanOrEqual(1);
    expect(await db.select().from(notifications).where(eq(notifications.id, old!.id))).toHaveLength(0);
  });
});

describe("badge reconciliation", () => {
  async function attend(memberId: string, n: number) {
    for (let i = 0; i < n; i++) {
      const [meet] = await db
        .insert(meets)
        .values({
          title: `Meet ${i}`,
          type: "gbm",
          mode: "offline",
          startsAt: NOW,
          endsAt: NOW,
          audience: { kind: "all" },
        })
        .returning();
      await db
        .insert(attendanceRecords)
        .values({ meetId: meet!.id, memberId, status: "present", source: "manual" });
    }
  }
  const badgesOf = (memberId: string) =>
    db.select().from(memberBadges).where(eq(memberBadges.memberId, memberId));

  it("awards Showed Up levels as counts grow, never twice, never lower rungs again", async () => {
    const m = await createMember({ name: "Regular", onboarded: false });
    await attend(m.id, 5);
    await reconcileBadges(NOW);
    expect((await badgesOf(m.id)).map((b) => [b.badgeKey, b.level])).toEqual([["showed_up", 5]]);
    await attend(m.id, 6);
    await reconcileBadges(NOW);
    const again = await reconcileBadges(NOW);
    expect((await badgesOf(m.id)).map((b) => b.level).sort((x, y) => x - y)).toEqual([5, 10]);
    expect(again.awarded).toBe(0);
    expect((await notesFor(m.id, "badge.earned")).map((n) => n.title).sort()).toEqual([
      "You earned Showed Up · 10",
      "You earned Showed Up · 5",
    ]);
  });

  it("only awards Got the Internship when the member shared the outcome", async () => {
    const m = await createMember({ name: "Intern", onboarded: false });
    const [opp] = await db
      .insert(opportunities)
      .values({
        title: "SWE intern",
        organisation: "Acme",
        type: "internship",
        link: "https://example.com/i",
      })
      .returning();
    const [app] = await db
      .insert(opportunityApplications)
      .values({ opportunityId: opp!.id, memberId: m.id, status: "selected" })
      .returning();
    await reconcileBadges(NOW);
    expect(await badgesOf(m.id)).toHaveLength(0);
    await db
      .update(opportunityApplications)
      .set({ sharePublicly: true })
      .where(eq(opportunityApplications.id, app!.id));
    await reconcileBadges(NOW);
    expect((await badgesOf(m.id)).map((b) => b.badgeKey)).toEqual(["got_the_internship"]);
  });

  it("skips deactivated members", async () => {
    const m = await createMember({ name: "Gone", status: "inactive", onboarded: true });
    await reconcileBadges(NOW);
    expect(await badgesOf(m.id)).toHaveLength(0);
  });
});

describe("job isolation", () => {
  it("one failing job is reported while the others still run", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret-value");
    await t.client.exec("DROP TABLE collab_interests; DROP TABLE collab_posts CASCADE;");
    const grad = await createMember({ name: "Late Grad", gradYear: 2025, status: "active" });
    const res = await GET(cronRequest("Bearer s3cret-value"));
    const body = (await res.json()) as { ok: boolean; jobs: Record<string, { ok: boolean; error?: string }> };
    expect(res.status).toBe(500);
    expect(body.ok).toBe(false);
    expect(body.jobs.collabExpiry).toEqual({ ok: false, error: "Failed. See the server logs." });
    expect(body.jobs.alumni?.ok).toBe(true);
    expect(body.jobs.digest?.ok).toBe(true);
    expect((await db.select().from(members).where(eq(members.id, grad.id)))[0]?.status).toBe("alumni");
  });
});
