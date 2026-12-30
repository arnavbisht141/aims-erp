import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { finalizeMeet, reviewExcuse, setAttendance, submitExcuse } from "@/server/actions/attendance";
import {
  getAttendanceCsv,
  getAttendanceGrid,
  getManualMarking,
  getMemberAttendanceStats,
  getMyAttendance,
  listAttendanceForMeet,
  listPendingExcuses,
} from "@/server/data/attendance";
import { getAttendanceAdminQueue, getExcuseNudges } from "@/server/data/meets";
import { db } from "@/server/db";
import {
  attendanceRecords,
  auditLog,
  meets,
  memberBadges,
  members,
  notifications,
  projectMembers,
  projects,
} from "@/server/db/schema";
import { ForbiddenError } from "@/server/errors";
import { createTestDb } from "../helpers/db";
import { createCast, createMember, NOW, viewerFor, type Cast } from "../helpers/factories";
import { actAs } from "../helpers/state";

/**
 * Recording, excuses and who sees what (docs/modules/02 §3.4–§5, docs/03 §5.3):
 * - a 1st year sees only their own records, anywhere;
 * - core sees everyone's present/absent and excuse flags, never the reason text;
 * - reason text: the member, attendance managers, council, honorable (excuse_view_reason).
 */

let t: Awaited<ReturnType<typeof createTestDb>>;
let cast: Cast;

const DAY = 86_400_000;
let meetCount = 0;
async function insertMeet(p: Partial<typeof meets.$inferInsert> = {}) {
  const startsAt = p.startsAt ?? new Date(NOW.getTime() - 2 * DAY);
  const [m] = await db
    .insert(meets)
    .values({
      title: `Meet ${++meetCount}`,
      type: "gbm",
      mode: "offline",
      startsAt,
      endsAt: new Date(startsAt.getTime() + 90 * 60_000),
      audience: { kind: "all" },
      status: "completed",
      createdBy: cast.council.id,
      ...p,
    })
    .returning();
  return m!;
}

async function insertRecord(
  meetId: string,
  memberId: string,
  p: Partial<typeof attendanceRecords.$inferInsert> = {},
) {
  const [r] = await db
    .insert(attendanceRecords)
    .values({ meetId, memberId, status: "absent", source: "manual", ...p })
    .returning();
  return r!;
}

async function as(who: { id: string }) {
  actAs(await viewerFor(who.id));
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  t = await createTestDb();
  cast = await createCast();
  await db.update(members).set({ createdAt: new Date("2026-08-01T00:00:00Z") });
});
afterAll(async () => {
  vi.useRealTimers();
  await t.close();
});

describe("who sees which attendance (03 §5.3)", () => {
  let meetId: string;

  beforeAll(async () => {
    const m = await insertMeet({ title: "GBM: privacy" });
    meetId = m.id;
    await insertRecord(meetId, cast.firstYear.id, {
      excuseStatus: "pending",
      excuseReason: "Fever, stayed in the hostel.",
      excuseCategory: "health",
      excuseSubmittedAt: NOW,
    });
    await insertRecord(meetId, cast.firstYear2.id, { status: "present" });
    await insertRecord(meetId, cast.core.id, { status: "present" });
  });

  it("a 1st year sees only their own record, with their own reason", async () => {
    const rows = await listAttendanceForMeet(await viewerFor(cast.firstYear.id), meetId);
    expect(rows).toHaveLength(1);
    expect(rows![0]).toMatchObject({
      isSelf: true,
      flag: "absent_pending",
      excuseReason: "Fever, stayed in the hostel.",
      excuseCategory: "health",
    });
    const other = await listAttendanceForMeet(await viewerFor(cast.firstYear2.id), meetId);
    expect(other).toEqual([
      expect.objectContaining({
        member: expect.objectContaining({ id: cast.firstYear2.id }),
        flag: "present",
      }),
    ]);
  });

  it("core sees everyone's flags, including that an excuse exists, but never the reason", async () => {
    const rows = await listAttendanceForMeet(await viewerFor(cast.core.id), meetId);
    expect(rows).toHaveLength(3);
    const arjun = rows!.find((r) => r.member.id === cast.firstYear.id)!;
    expect(arjun).toMatchObject({
      flag: "absent_pending",
      excuseReason: null,
      excuseCategory: null,
      excuseReviewNote: null,
    });
  });

  it("attendance managers, council, honorable, alumni and the tech admin can read the reason", async () => {
    for (const who of [cast.attendanceManager, cast.council, cast.honorable, cast.alumni, cast.techAdmin]) {
      const rows = await listAttendanceForMeet(await viewerFor(who.id), meetId);
      expect(rows?.find((r) => r.member.id === cast.firstYear.id)?.excuseReason, who.name).toBe(
        "Fever, stayed in the hostel.",
      );
    }
  });

  it("own history and stats are always your own; others' stats need view_all", async () => {
    const mine = await getMyAttendance(await viewerFor(cast.firstYear.id), NOW);
    expect(mine.records.map((r) => r.meetId)).toContain(meetId);
    expect(mine.records.every((r) => r.meetTitle !== undefined)).toBe(true);
    expect(await getMemberAttendanceStats(await viewerFor(cast.firstYear.id), cast.firstYear2.id)).toBeNull();
    expect(
      await getMemberAttendanceStats(await viewerFor(cast.firstYear.id), cast.firstYear.id),
    ).not.toBeNull();
    expect(await getMemberAttendanceStats(await viewerFor(cast.core.id), cast.firstYear.id)).toMatchObject({
      attended: 0,
    });
  });

  it("the excuse queue is for reviewers; reasons follow excuse_view_reason", async () => {
    await expect(listPendingExcuses(await viewerFor(cast.firstYear.id))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(listPendingExcuses(await viewerFor(cast.core.id))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listPendingExcuses(await viewerFor(cast.honorable.id))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    for (const who of [cast.attendanceManager, cast.council]) {
      const queue = await listPendingExcuses(await viewerFor(who.id));
      expect(queue.find((q) => q.member.id === cast.firstYear.id)).toMatchObject({
        reason: "Fever, stayed in the hostel.",
        category: "health",
      });
    }
  });

  it("the grid and its CSV are for view_all holders and carry flags only", async () => {
    await expect(getAttendanceGrid(await viewerFor(cast.firstYear.id), {}, NOW)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    const grid = await getAttendanceGrid(await viewerFor(cast.core.id), {}, NOW);
    const row = grid.rows.find((r) => r.member.id === cast.firstYear.id)!;
    expect(row.cells[meetId]).toBe("absent_pending");
    const csv = await getAttendanceCsv(await viewerFor(cast.core.id), {});
    expect(csv).not.toContain("Fever");
    expect(csv.split("\n")[0]).toContain("GBM: privacy");
  });
});

describe("project-team meets stay with their team (03 §5.2)", () => {
  it("are left out of the grid and the excuse queue for people outside the team", async () => {
    const [p] = await db
      .insert(projects)
      .values({
        slug: "drone-vision",
        title: "Drone vision",
        kind: "independent",
        status: "active",
        proposedBy: cast.firstYear2.id,
      })
      .returning();
    await db.insert(projectMembers).values({ projectId: p!.id, memberId: cast.firstYear2.id, role: "lead" });
    const m = await insertMeet({
      title: "Drone vision sync",
      type: "project_meet",
      audience: { kind: "project", projectId: p!.id },
      projectId: p!.id,
    });
    await insertRecord(m.id, cast.firstYear2.id, {
      excuseStatus: "pending",
      excuseReason: "Exam",
      excuseSubmittedAt: NOW,
    });

    const coreGrid = await getAttendanceGrid(await viewerFor(cast.core.id), {}, NOW);
    expect(coreGrid.meets.map((x) => x.id)).not.toContain(m.id);
    const councilGrid = await getAttendanceGrid(await viewerFor(cast.council.id), {}, NOW);
    expect(councilGrid.meets.map((x) => x.id)).toContain(m.id);

    expect(
      (await listPendingExcuses(await viewerFor(cast.attendanceManager.id))).map((q) => q.meetId),
    ).not.toContain(m.id);
    expect((await listPendingExcuses(await viewerFor(cast.council.id))).map((q) => q.meetId)).toContain(m.id);

    await as(cast.attendanceManager);
    const [rec] = await db.select().from(attendanceRecords).where(eq(attendanceRecords.meetId, m.id));
    const res = await reviewExcuse({ recordId: rec!.id, decision: "accepted" });
    expect(!res.ok && res.error.code).toBe("not_found");
  });
});

describe("manual marking and finalising (docs/modules/02 §3.4)", () => {
  it("an attendance manager marks people; Undo clears the mark; every change is audited", async () => {
    const m = await insertMeet({ title: "GBM: manual", status: "scheduled" });
    await as(cast.firstYear);
    const denied = await setAttendance({
      meetId: m.id,
      marks: [{ memberId: cast.firstYear.id, status: "present" }],
    });
    expect(!denied.ok && denied.error.code).toBe("forbidden");

    await as(cast.attendanceManager);
    const res = await setAttendance({
      meetId: m.id,
      marks: [
        { memberId: cast.firstYear.id, status: "present" },
        { memberId: cast.firstYear2.id, status: "absent" },
        { memberId: cast.alumni.id, status: "present" },
      ],
    });
    expect(res.ok && res.data.changed).toBe(3);
    const recs = await db.select().from(attendanceRecords).where(eq(attendanceRecords.meetId, m.id));
    // Alumni are never expected: a present alumnus is an extra.
    expect(recs.find((r) => r.memberId === cast.alumni.id)).toMatchObject({
      status: "present",
      expected: false,
      source: "manual",
    });
    expect(recs.find((r) => r.memberId === cast.firstYear.id)).toMatchObject({
      expected: true,
      markedBy: cast.attendanceManager.id,
    });

    const undo = await setAttendance({
      meetId: m.id,
      marks: [{ memberId: cast.firstYear2.id, status: "unmarked" }],
    });
    expect(undo.ok).toBe(true);
    const cleared = recs.find((r) => r.memberId === cast.firstYear2.id)!;
    expect(
      await db.select().from(attendanceRecords).where(eq(attendanceRecords.id, cleared.id)),
    ).toHaveLength(0);
    const [del] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "attendance.delete"), eq(auditLog.entityId, cleared.id)));
    expect(del).toMatchObject({
      actorMemberId: cast.attendanceManager.id,
      before: { status: "absent" },
      after: null,
    });

    const marking = await getManualMarking(await viewerFor(cast.attendanceManager.id), m.id, NOW);
    expect(marking?.rows.find((r) => r.id === cast.firstYear2.id)).toMatchObject({
      status: null,
      expected: true,
    });
    expect(marking?.rows.find((r) => r.id === cast.alumni.id)).toMatchObject({
      status: "present",
      expected: false,
    });
    expect(await getManualMarking(await viewerFor(cast.core.id), m.id, NOW)).toBeNull();
  });

  it("finalising marks the unmarked expected people absent, nudges them and completes the meet", async () => {
    const m = await insertMeet({ title: "GBM: finalise", status: "scheduled" });
    await as(cast.attendanceManager);
    await setAttendance({ meetId: m.id, marks: [{ memberId: cast.firstYear.id, status: "present" }] });
    const res = await finalizeMeet({ meetId: m.id });
    if (!res.ok) throw new Error(res.error.message);
    const recs = await db.select().from(attendanceRecords).where(eq(attendanceRecords.meetId, m.id));
    // Everyone studying is expected at an "all" meet: 7 active students, alumni excluded.
    expect(recs).toHaveLength(7);
    expect(recs.filter((r) => r.status === "absent").map((r) => r.memberId)).not.toContain(cast.alumni.id);
    expect(res.data).toEqual({ meetId: m.id, present: 1, absent: 6 });
    const [meet] = await db.select().from(meets).where(eq(meets.id, m.id));
    expect(meet?.status).toBe("completed");
    const nudged = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.type, "attendance.absent"), eq(notifications.entityId, m.id)));
    // The manager finalising doesn't notify themselves.
    expect(nudged.map((n) => n.recipientId).sort()).toEqual(
      [cast.firstYear2.id, cast.core.id, cast.council.id, cast.honorable.id, cast.techAdmin.id].sort(),
    );
  });

  it("refuses to finalise a meet that hasn't started", async () => {
    const m = await insertMeet({
      title: "GBM: future",
      status: "scheduled",
      startsAt: new Date(NOW.getTime() + DAY),
    });
    await as(cast.attendanceManager);
    const res = await finalizeMeet({ meetId: m.id });
    expect(!res.ok && res.error).toMatchObject({
      code: "conflict",
      message: "This meet hasn't started yet.",
    });
  });

  it("awards Showed Up at 5 meets attended, once", async () => {
    await as(cast.attendanceManager);
    for (let i = 0; i < 6; i++) {
      const m = await insertMeet({
        title: `Workshop ${i}`,
        type: "workshop",
        startsAt: new Date(NOW.getTime() - (20 + i) * DAY),
      });
      await setAttendance({ meetId: m.id, marks: [{ memberId: cast.honorable.id, status: "present" }] });
    }
    const badges = await db
      .select()
      .from(memberBadges)
      .where(and(eq(memberBadges.memberId, cast.honorable.id), eq(memberBadges.badgeKey, "showed_up")));
    expect(badges.map((b) => b.level)).toEqual([5]);
  });
});

describe("excuses (docs/modules/02 §4)", () => {
  it("accepts a reason within the window and audits the flag, not the text", async () => {
    const m = await insertMeet({ title: "GBM: recent" });
    const rec = await insertRecord(m.id, cast.firstYear.id);
    expect(await getExcuseNudges(await viewerFor(cast.firstYear.id), NOW)).toEqual(
      expect.arrayContaining([expect.objectContaining({ recordId: rec.id })]),
    );

    await as(cast.firstYear);
    const res = await submitExcuse({
      recordId: rec.id,
      reason: "Lab viva clashed with it.",
      category: "academic",
    });
    expect(res.ok).toBe(true);
    const [after] = await db.select().from(attendanceRecords).where(eq(attendanceRecords.id, rec.id));
    expect(after).toMatchObject({
      excuseStatus: "pending",
      excuseReason: "Lab viva clashed with it.",
      excuseCategory: "academic",
    });
    expect(after!.excuseSubmittedAt).toEqual(NOW);
    const [audit] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "attendance.excuse_submit"), eq(auditLog.entityId, rec.id)));
    expect(JSON.stringify(audit)).not.toContain("viva");
    expect(audit?.after).toEqual({ excuseStatus: "pending", category: "academic" });
    // Submitted: the Home nudge goes away.
    expect(
      (await getExcuseNudges(await viewerFor(cast.firstYear.id), NOW)).map((n) => n.recordId),
    ).not.toContain(rec.id);
  });

  it("rejects a reason after the window, with the date it closed", async () => {
    const m = await insertMeet({ title: "GBM: old", startsAt: new Date("2026-12-10T12:00:00Z") });
    const rec = await insertRecord(m.id, cast.firstYear.id);
    await as(cast.firstYear);
    const res = await submitExcuse({ recordId: rec.id, reason: "Forgot to say", category: null });
    expect(!res.ok && res.error).toMatchObject({
      code: "forbidden",
      message: "The window for this one closed on 17 Dec 2026.",
    });
    expect(await getExcuseNudges(await viewerFor(cast.firstYear.id), NOW)).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ recordId: rec.id })]),
    );
  });

  it("won't take a reason for a present record or someone else's record", async () => {
    const m = await insertMeet({ title: "GBM: present" });
    const present = await insertRecord(m.id, cast.firstYear.id, { status: "present" });
    const theirs = await insertRecord(m.id, cast.firstYear2.id);
    await as(cast.firstYear);
    const a = await submitExcuse({ recordId: present.id, reason: "x", category: null });
    expect(!a.ok && a.error.message).toBe(
      "You were marked present for this one, so there's nothing to explain.",
    );
    const b = await submitExcuse({ recordId: theirs.id, reason: "x", category: null });
    expect(!b.ok && b.error.code).toBe("not_found");
  });

  it("reviewers decide; the member hears back; nobody reviews their own; a decision is final", async () => {
    const m = await insertMeet({ title: "Workshop: review" });
    const arjun = await insertRecord(m.id, cast.firstYear.id, {
      excuseStatus: "pending",
      excuseReason: "Exam",
      excuseSubmittedAt: NOW,
    });
    const meher = await insertRecord(m.id, cast.attendanceManager.id, {
      excuseStatus: "pending",
      excuseReason: "Ill",
      excuseSubmittedAt: NOW,
    });

    await as(cast.firstYear2);
    const denied = await reviewExcuse({ recordId: arjun.id, decision: "accepted" });
    expect(!denied.ok && denied.error.code).toBe("forbidden");

    await as(cast.attendanceManager);
    const own = await reviewExcuse({ recordId: meher.id, decision: "accepted" });
    expect(!own.ok && own.error.message).toBe("Ask someone else to review your own reason.");
    const ok = await reviewExcuse({
      recordId: arjun.id,
      decision: "rejected",
      note: "GBMs are announced a week ahead.",
    });
    expect(ok.ok).toBe(true);
    const twice = await reviewExcuse({ recordId: arjun.id, decision: "accepted" });
    expect(!twice.ok && twice.error.message).toBe("Someone already reviewed this one.");

    const [n] = await db
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.type, "attendance.excuse_decided"),
          eq(notifications.recipientId, cast.firstYear.id),
        ),
      );
    expect(n).toMatchObject({
      title: "Your reason for Workshop: review wasn't accepted",
      body: "GBMs are announced a week ahead.",
      link: `/meets/${m.id}`,
    });
    const [audit] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "attendance.excuse_review"), eq(auditLog.entityId, arjun.id)));
    expect(audit).toMatchObject({
      actorMemberId: cast.attendanceManager.id,
      after: { excuseStatus: "rejected" },
    });

    // Rejected within the window: the member may try again; accepted is final.
    await as(cast.firstYear);
    expect(
      (
        await submitExcuse({
          recordId: arjun.id,
          reason: "It was a mid-sem exam, here's the datesheet.",
          category: "academic",
        })
      ).ok,
    ).toBe(true);
    await as(cast.council);
    expect((await reviewExcuse({ recordId: arjun.id, decision: "accepted" })).ok).toBe(true);
    await as(cast.firstYear);
    const done = await submitExcuse({ recordId: arjun.id, reason: "again", category: null });
    expect(!done.ok && done.error.message).toBe("Your reason was already accepted.");
  });

  it("accepted excuses leave the denominator: 'attended of expected'", async () => {
    const solo = await createMember({ name: "Stat Person", tier: "member" });
    await db
      .update(members)
      .set({ createdAt: new Date("2026-08-01T00:00:00Z") })
      .where(eq(members.id, solo.id));
    const mk = async (
      status: "present" | "absent",
      excuseStatus: "none" | "accepted" = "none",
      countsTowardStats = true,
    ) => insertRecord((await insertMeet({ countsTowardStats })).id, solo.id, { status, excuseStatus });
    await mk("present");
    await mk("present");
    await mk("absent");
    await mk("absent", "accepted");
    await mk("present", "none", false);
    const mine = await getMyAttendance(await viewerFor(solo.id), NOW);
    expect(mine.stats).toMatchObject({ attended: 2, expected: 3, percent: 67, excused: 1 });
  });
});

describe("Home queue for attendance people", () => {
  it("counts pending excuses and meets to finalise; null for everyone else", async () => {
    expect(await getAttendanceAdminQueue(await viewerFor(cast.firstYear.id), NOW)).toBeNull();
    expect(await getAttendanceAdminQueue(await viewerFor(cast.core.id), NOW)).toBeNull();
    const queue = await getAttendanceAdminQueue(await viewerFor(cast.attendanceManager.id), NOW);
    const pending = (await listPendingExcuses(await viewerFor(cast.attendanceManager.id))).length;
    expect(queue?.pendingExcuses).toBe(pending);
    expect(queue!.meetsToFinalize).toBeGreaterThanOrEqual(1); // "GBM: manual" is still scheduled
  });
});

describe("CSV export", () => {
  it("neutralises formulas in names and titles", async () => {
    const evil = await createMember({ name: '=HYPERLINK("http://x","hi")', tier: "member" });
    const m = await insertMeet({ title: "+cmd|calc", startsAt: new Date(NOW.getTime() - 3 * DAY) });
    await insertRecord(m.id, evil.id, { status: "present" });
    const csv = await getAttendanceCsv(await viewerFor(cast.council.id), {});
    expect(csv).toContain(`"'=HYPERLINK(""http://x"",""hi"")"`);
    expect(csv).toContain("'+cmd|calc");
    expect(csv).not.toMatch(/(^|,)[=+@]/m);
  });
});
