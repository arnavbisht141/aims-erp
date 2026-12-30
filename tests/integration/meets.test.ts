import { and, eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { GET as calendarGET } from "@/app/(app)/meets/[id]/calendar/route";
import { GET as exportGET } from "@/app/(app)/meets/stats/export/route";
import {
  addMeetDocument,
  cancelMeet,
  createMeet,
  removeMeetDocument,
  saveMinutes,
  updateMeet,
} from "@/server/actions/meets";
import { canViewMeetById, getMeet, getMeetForEdit, getUpNextMeet, listMeets } from "@/server/data/meets";
import { db } from "@/server/db";
import {
  attendanceRecords,
  auditLog,
  meetCustomAudience,
  meets,
  members,
  notifications,
  projectMembers,
  projects,
} from "@/server/db/schema";
import { createTestDb } from "../helpers/db";
import { createCast, NOW, viewerFor, type Cast } from "../helpers/factories";
import { actAs } from "../helpers/state";

/**
 * Meets (docs/modules/02 §1–§2) and their visibility (docs/03 §5.2):
 * GBMs, workshops and "all" meets: everyone. Year, tier and custom meets: their audience, plus council,
 * honorable and attendance.view_all holders. Project-team meets: the team, council and honorable.
 */

let t: Awaited<ReturnType<typeof createTestDb>>;
let cast: Cast;
let projectId: string;
const DAY = 86_400_000;

let n = 0;
async function insertMeet(p: Partial<typeof meets.$inferInsert> = {}) {
  const startsAt = p.startsAt ?? new Date(NOW.getTime() + 3 * DAY);
  const [m] = await db
    .insert(meets)
    .values({
      title: `Meet ${++n}`,
      type: "other",
      mode: "offline",
      location: "LT-1",
      startsAt,
      endsAt: new Date(startsAt.getTime() + 60 * 60_000),
      audience: { kind: "all" },
      createdBy: cast.council.id,
      ...p,
    })
    .returning();
  return m!;
}

async function as(who: { id: string }) {
  actAs(await viewerFor(who.id));
}

/** "2027-01-05T18:00" style IST wall time for the form. */
const local = (d: Date) => new Date(d.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 16);

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  t = await createTestDb();
  cast = await createCast();
  await db.update(members).set({ createdAt: new Date("2026-08-01T00:00:00Z") });
  const [p] = await db
    .insert(projects)
    .values({
      slug: "mess-bot",
      title: "Mess menu bot",
      kind: "independent",
      status: "active",
      proposedBy: cast.firstYear.id,
    })
    .returning();
  projectId = p!.id;
  await db.insert(projectMembers).values([
    { projectId, memberId: cast.firstYear.id, role: "lead" },
    { projectId, memberId: cast.firstYear2.id, role: "member" },
  ]);
});
afterAll(async () => {
  vi.useRealTimers();
  await t.close();
});

describe("visibility by audience kind (03 §5.2)", () => {
  type Who = keyof Cast;
  const everyone: Who[] = [
    "firstYear",
    "firstYear2",
    "core",
    "council",
    "honorable",
    "alumni",
    "techAdmin",
    "attendanceManager",
  ];

  async function seenBy(meetId: string): Promise<Who[]> {
    const out: Who[] = [];
    for (const who of everyone) {
      const v = await viewerFor(cast[who].id);
      const byId = await canViewMeetById(v, meetId);
      const detail = (await getMeet(v, meetId, NOW)) !== null;
      const listed = (await listMeets(v, { tab: "upcoming", now: NOW })).some((m) => m.id === meetId);
      // The three entry points must always agree.
      expect([byId, detail, listed], `${who} on ${meetId}`).toEqual([byId, byId, byId]);
      if (byId) out.push(who);
    }
    return out;
  }

  it("GBMs, workshops and 'all' meets: everyone, alumni included", async () => {
    expect(await seenBy((await insertMeet({ type: "gbm" })).id)).toEqual(everyone);
    expect(
      await seenBy((await insertMeet({ type: "workshop", audience: { kind: "years", years: [2] } })).id),
    ).toEqual(everyone);
    expect(await seenBy((await insertMeet({ audience: { kind: "all" } })).id)).toEqual(everyone);
  });

  it("tier meets: the tier, plus council, honorable and view_all holders", async () => {
    const m = await insertMeet({ type: "council", audience: { kind: "tiers", tiers: ["council"] } });
    expect(await seenBy(m.id)).toEqual([
      "core",
      "council",
      "honorable",
      "alumni",
      "techAdmin",
      "attendanceManager",
    ]);
  });

  it("year meets: that year, plus the senior and view_all viewers", async () => {
    const firstYears = await insertMeet({ type: "year_meet", audience: { kind: "years", years: [1] } });
    expect(await seenBy(firstYears.id)).toEqual(everyone);
    const secondYears = await insertMeet({ type: "year_meet", audience: { kind: "years", years: [2] } });
    expect(await seenBy(secondYears.id)).toEqual([
      "core",
      "council",
      "honorable",
      "alumni",
      "techAdmin",
      "attendanceManager",
    ]);
  });

  it("custom meets: the people listed, plus the senior and view_all viewers", async () => {
    const m = await insertMeet({ audience: { kind: "custom" } });
    await db.insert(meetCustomAudience).values({ meetId: m.id, memberId: cast.firstYear.id });
    expect(await seenBy(m.id)).toEqual([
      "firstYear",
      "core",
      "council",
      "honorable",
      "alumni",
      "techAdmin",
      "attendanceManager",
    ]);
  });

  it("project-team meets: the team, council, honorable and the tech admin; not view_all alone", async () => {
    const m = await insertMeet({ type: "project_meet", audience: { kind: "project", projectId }, projectId });
    expect(await seenBy(m.id)).toEqual([
      "firstYear",
      "firstYear2",
      "council",
      "honorable",
      "alumni",
      "techAdmin",
    ]);
    // Someone who left the team loses it.
    await db
      .update(projectMembers)
      .set({ leftAt: NOW })
      .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.memberId, cast.firstYear2.id)));
    expect(await canViewMeetById(await viewerFor(cast.firstYear2.id), m.id)).toBe(false);
    await db
      .update(projectMembers)
      .set({ leftAt: null })
      .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.memberId, cast.firstYear2.id)));
  });
});

describe("lists and detail", () => {
  it("splits upcoming and past, filters by type, and shows my flag and the headcount", async () => {
    const past = await insertMeet({
      title: "Past workshop",
      type: "workshop",
      startsAt: new Date(NOW.getTime() - 5 * DAY),
      status: "completed",
    });
    await db.insert(attendanceRecords).values([
      {
        meetId: past.id,
        memberId: cast.firstYear.id,
        status: "absent",
        source: "manual",
        excuseStatus: "accepted",
        excuseReason: "Viva",
      },
      { meetId: past.id, memberId: cast.firstYear2.id, status: "present", source: "manual" },
      { meetId: past.id, memberId: cast.core.id, status: "present", source: "manual" },
    ]);
    const v = await viewerFor(cast.firstYear.id);
    const pastList = await listMeets(v, { tab: "past", now: NOW });
    expect(pastList.find((m) => m.id === past.id)).toMatchObject({
      headcount: 2,
      myFlag: "absent_accepted",
      typeLabel: "Workshop",
    });
    expect((await listMeets(v, { tab: "upcoming", now: NOW })).some((m) => m.id === past.id)).toBe(false);
    expect((await listMeets(v, { tab: "past", now: NOW, type: "gbm" })).some((m) => m.id === past.id)).toBe(
      false,
    );

    const detail = await getMeet(v, past.id, NOW);
    expect(detail).toMatchObject({
      headcount: 2,
      expectedForMe: true,
      my: { flag: "absent_accepted", excuseReason: "Viva" },
    });
    expect(detail?.can).toEqual({ edit: false, record: false, writeMinutes: false, viewAttendance: false });
    // Another 1st year's detail carries only their own record.
    expect((await getMeet(await viewerFor(cast.firstYear2.id), past.id, NOW))?.my).toMatchObject({
      flag: "present",
      excuseReason: null,
    });
    expect((await getMeet(await viewerFor(cast.attendanceManager.id), past.id, NOW))?.can).toMatchObject({
      edit: true,
      record: true,
      viewAttendance: true,
    });
  });

  it("returns null for meets that don't exist", async () => {
    expect(
      await getMeet(await viewerFor(cast.council.id), "00000000-0000-4000-8000-000000000000", NOW),
    ).toBeNull();
  });
});

describe("scheduling (docs/modules/02 §2)", () => {
  const base = () => {
    const start = new Date(NOW.getTime() + 7 * DAY);
    return {
      title: "GBM #5: Mid-year review",
      type: "gbm",
      mode: "offline" as const,
      startsAt: local(start),
      endsAt: local(new Date(start.getTime() + 90 * 60_000)),
      location: "LT-1",
      audience: { kind: "all" as const },
    };
  };

  it("council and attendance managers can schedule; a 1st year can't", async () => {
    await as(cast.firstYear);
    const denied = await createMeet(base());
    expect(!denied.ok && denied.error).toMatchObject({
      code: "forbidden",
      message: "Only council and attendance managers can schedule meets.",
    });
    await as(cast.attendanceManager);
    expect(
      (
        await createMeet({
          ...base(),
          title: "Workshop: CNNs",
          type: "workshop",
          audience: { kind: "years", years: [1] },
        })
      ).ok,
    ).toBe(true);
  });

  it("notifies the expected audience (not the scheduler, not alumni) and stores IST times as UTC", async () => {
    await as(cast.council);
    const res = await createMeet(base());
    if (!res.ok) throw new Error(res.error.message);
    const [m] = await db.select().from(meets).where(eq(meets.id, res.data.meetId));
    expect(m?.startsAt.toISOString()).toBe(new Date(NOW.getTime() + 7 * DAY).toISOString());
    const sent = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.type, "meet.scheduled"), eq(notifications.entityId, res.data.meetId)));
    expect(sent.map((x) => x.recipientId).sort()).toEqual(
      [cast.firstYear, cast.firstYear2, cast.core, cast.honorable, cast.techAdmin, cast.attendanceManager]
        .map((x) => x.id)
        .sort(),
    );
    expect(sent[0]?.title).toBe("New GBM: GBM #5: Mid-year review");
  });

  it("validates with friendly copy", async () => {
    await as(cast.council);
    const backwards = await createMeet({ ...base(), endsAt: base().startsAt });
    expect(!backwards.ok && backwards.error.fieldErrors?.endsAt).toEqual(["It has to end after it starts."]);
    const nowhere = await createMeet({ ...base(), location: "" });
    expect(!nowhere.ok && nowhere.error.fieldErrors?.location).toEqual(["Where is it? Add a room or venue."]);
    const nobody = await createMeet({ ...base(), audience: { kind: "custom" }, customMemberIds: [] });
    expect(!nobody.ok && nobody.error.fieldErrors?.customMemberIds).toEqual(["Add at least one person."]);
    const badType = await createMeet({ ...base(), type: "hackathon" });
    expect(!badType.ok && badType.error.fieldErrors?.type).toEqual(["Pick a meet type."]);
  });

  it("rescheduling is audited and tells people it moved; only the scheduler or council may edit", async () => {
    await as(cast.attendanceManager);
    const res = await createMeet({
      ...base(),
      title: "Workshop: RNNs",
      type: "workshop",
      audience: { kind: "years", years: [1] },
      notify: false,
    });
    if (!res.ok) throw new Error(res.error.message);
    const form = await getMeetForEdit(await viewerFor(cast.attendanceManager.id), res.data.meetId);
    expect(form).toMatchObject({ title: "Workshop: RNNs", startsAt: new Date(NOW.getTime() + 7 * DAY) });

    await as(cast.core);
    const denied = await updateMeet({ ...base(), meetId: res.data.meetId, title: "Hijack" });
    expect(!denied.ok && denied.error.code).toBe("forbidden");

    await as(cast.attendanceManager);
    const later = new Date(NOW.getTime() + 8 * DAY);
    const moved = await updateMeet({
      ...base(),
      meetId: res.data.meetId,
      title: "Workshop: RNNs",
      type: "workshop",
      audience: { kind: "years", years: [1] },
      startsAt: local(later),
      endsAt: local(new Date(later.getTime() + 60 * 60_000)),
    });
    expect(moved.ok).toBe(true);
    const [audit] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "meet.reschedule"), eq(auditLog.entityId, res.data.meetId)));
    expect(audit?.actorMemberId).toBe(cast.attendanceManager.id);
    const told = await db
      .select()
      .from(notifications)
      .where(
        and(eq(notifications.entityId, res.data.meetId), eq(notifications.title, "Moved: Workshop: RNNs")),
      );
    expect(told.map((x) => x.recipientId).sort()).toEqual([cast.firstYear.id, cast.firstYear2.id].sort());
  });

  it("cancelling is audited and announced; a completed meet can't be cancelled", async () => {
    const m = await insertMeet({ title: "Reading group", audience: { kind: "custom" } });
    await db.insert(meetCustomAudience).values({ meetId: m.id, memberId: cast.firstYear.id });
    await as(cast.council);
    expect((await cancelMeet({ meetId: m.id })).ok).toBe(true);
    const [audit] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "meet.cancel"), eq(auditLog.entityId, m.id)));
    expect(audit?.after).toEqual({ status: "cancelled" });
    const [note] = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.entityId, m.id), eq(notifications.recipientId, cast.firstYear.id)));
    expect(note?.title).toBe("Cancelled: Reading group");
    // Cancelled meets don't show as "up next".
    expect((await getUpNextMeet(await viewerFor(cast.firstYear.id), NOW))?.id).not.toBe(m.id);

    const done = await insertMeet({
      title: "Done",
      status: "completed",
      startsAt: new Date(NOW.getTime() - DAY),
    });
    const res = await cancelMeet({ meetId: done.id });
    expect(!res.ok && res.error.message).toBe(
      "Attendance is already in for this one, so it can't be cancelled.",
    );
  });
});

describe("minutes and links (docs/modules/09 §4)", () => {
  it("minutes writers and the scheduler can write; members read", async () => {
    const m = await insertMeet({ title: "Council sync", type: "gbm", createdBy: cast.attendanceManager.id });
    await as(cast.firstYear);
    const denied = await saveMinutes({ meetId: m.id, bodyMd: "## Notes" });
    expect(!denied.ok && denied.error.code).toBe("forbidden");
    await as(cast.attendanceManager); // scheduled it
    expect((await saveMinutes({ meetId: m.id, bodyMd: "## Decisions\n- Fridays at 6" })).ok).toBe(true);
    await as(cast.council);
    expect(
      (await saveMinutes({ meetId: m.id, bodyMd: "## Decisions\n- Fridays at 6\n- Stickers only" })).ok,
    ).toBe(true);
    const detail = await getMeet(await viewerFor(cast.firstYear.id), m.id, NOW);
    expect(detail?.minutes).toMatchObject({
      bodyMd: "## Decisions\n- Fridays at 6\n- Stickers only",
      updatedByName: "Ananya Iyer",
    });

    const doc = await addMeetDocument({
      meetId: m.id,
      title: "Slides",
      url: "https://docs.google.com/presentation/d/abc",
      kind: "slides",
    });
    if (!doc.ok) throw new Error(doc.error.message);
    const bad = await addMeetDocument({
      meetId: m.id,
      title: "Slides",
      url: "javascript:alert(1)",
      kind: "slides",
    });
    expect(bad.ok).toBe(false);
    expect((await getMeet(await viewerFor(cast.firstYear.id), m.id, NOW))?.documents).toEqual([
      {
        id: doc.data.documentId,
        title: "Slides",
        url: "https://docs.google.com/presentation/d/abc",
        kind: "slides",
      },
    ]);
    await as(cast.firstYear);
    expect((await removeMeetDocument({ documentId: doc.data.documentId })).ok).toBe(false);
    await as(cast.council);
    expect((await removeMeetDocument({ documentId: doc.data.documentId })).ok).toBe(true);
  });
});

describe("Home: up next", () => {
  it("is the next meet I'm expected at, not just one I can see; alumni have none", async () => {
    await db.update(meets).set({ status: "cancelled" }).where(eq(meets.status, "scheduled"));
    const council = await insertMeet({
      title: "Council only",
      type: "council",
      audience: { kind: "tiers", tiers: ["council"] },
      startsAt: new Date(NOW.getTime() + DAY),
    });
    const gbm = await insertMeet({
      title: "GBM soon",
      type: "gbm",
      mode: "hybrid",
      meetLink: "https://meet.google.com/abc-defg-hij",
      startsAt: new Date(NOW.getTime() + 2 * DAY),
    });
    expect(await getUpNextMeet(await viewerFor(cast.firstYear.id), NOW)).toMatchObject({
      id: gbm.id,
      typeLabel: "GBM",
      mode: "hybrid",
      meetLink: "https://meet.google.com/abc-defg-hij",
    });
    expect((await getUpNextMeet(await viewerFor(cast.council.id), NOW))?.id).toBe(council.id);
    // Core can see the council meet (view_all) but isn't expected there.
    expect((await getUpNextMeet(await viewerFor(cast.core.id), NOW))?.id).toBe(gbm.id);
    expect(await getUpNextMeet(await viewerFor(cast.alumni.id), NOW)).toBeNull();
  });
});

describe("routes", () => {
  it("serves an .ics for meets you can see and 404s otherwise", async () => {
    const open = await insertMeet({ title: "Workshop: Diffusion, intro", type: "workshop" });
    const team = await insertMeet({
      title: "Team sync",
      type: "project_meet",
      audience: { kind: "project", projectId },
      projectId,
    });
    const call = (id: string) =>
      calendarGET(new NextRequest(`http://localhost/meets/${id}/calendar`), {
        params: Promise.resolve({ id }),
      });

    await as(cast.core);
    const ok = await call(open.id);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("Content-Type")).toBe("text/calendar; charset=utf-8");
    expect(await ok.text()).toContain("SUMMARY:Workshop: Diffusion\\, intro");
    expect((await call(team.id)).status).toBe(404);
    expect((await call("not-a-uuid")).status).toBe(404);
    actAs(null);
    expect((await call(open.id)).status).toBe(404);
  });

  it("exports the attendance CSV to view_all holders only", async () => {
    const req = () => new NextRequest("http://localhost/meets/stats/export?range=all");
    await as(cast.firstYear);
    expect((await exportGET(req())).status).toBe(404);
    await as(cast.core);
    const res = await exportGET(req());
    expect(res.status).toBe(200);
    expect((await res.text()).split("\n")[0]).toMatch(/^Member,Year,/);
  });
});
