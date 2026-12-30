import "server-only";
import { and, asc, count, desc, eq, gt, gte, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import type { Audience } from "@/lib/audience";
import { can, type Viewer } from "@/server/authz/access";
import { canEditMeet, canSubmitExcuse, canWriteMinutes } from "@/server/authz/policies";
import { db, type Queryable } from "@/server/db";
import {
  attendanceRecords,
  meetCustomAudience,
  meetDocuments,
  meetMinutes,
  meets,
  members,
  projectMembers,
  projects,
} from "@/server/db/schema";
import { activeProjectIdsFor, customAudienceFor } from "@/server/services/attendance/audience";
import { attendanceFlag, type AttendanceFlag } from "@/server/services/attendance/stats";
import { getSettings } from "./settings";

/**
 * Meets DAL (docs/modules/02). Visibility rule (docs/03 §5.2):
 * - GBMs, workshops and "all" meets: everyone;
 * - year/tier/custom meets: their audience, plus council, honorable and attendance.view_all holders;
 * - project-team meets: the team, council and honorable.
 * Headcount of a past meet is visible to anyone who can see the meet; who-was-there is attendance.ts.
 */
export type MeetVisibilityInput = { type: string; audience: Audience; projectId: string | null; id: string };
type VisibilityCtx = { inCustomAudience: boolean; onProjectTeam: boolean };

export function isMeetVisible(v: Viewer, m: MeetVisibilityInput, ctx: VisibilityCtx): boolean {
  if (v.isTechAdmin) return true;
  if (!can(v, "meet.view")) return false;
  const seniorViewer = v.tier === "council" || v.tier === "honorable";
  if (m.type === "gbm" || m.type === "workshop" || m.audience.kind === "all") return true;
  if (m.audience.kind === "project" || m.type === "project_meet") return ctx.onProjectTeam || seniorViewer;
  if (seniorViewer || can(v, "attendance.view_all")) return true;
  switch (m.audience.kind) {
    case "tiers":
      return m.audience.tiers.includes(v.tier);
    case "years":
      return v.yearOfStudy !== null && m.audience.years.includes(v.yearOfStudy);
    case "custom":
      return ctx.inCustomAudience;
    default:
      return false;
  }
}

/** Is the viewer in the meet's *expected* audience (narrower than "can see it")? Alumni never are. */
export function isViewerExpected(
  v: Viewer,
  m: Pick<MeetVisibilityInput, "audience">,
  ctx: VisibilityCtx,
): boolean {
  if (v.status === "alumni" || v.yearOfStudy === null) return false;
  const a = m.audience;
  switch (a.kind) {
    case "all":
      return true;
    case "tiers":
      return a.tiers.includes(v.tier);
    case "years":
      return a.years.includes(v.yearOfStudy);
    case "project":
      return ctx.onProjectTeam;
    case "custom":
      return ctx.inCustomAudience;
  }
}

function projectIdOf(m: Pick<MeetVisibilityInput, "audience" | "projectId">): string | null {
  return m.audience.kind === "project" ? m.audience.projectId : m.projectId;
}

/** `q` lets actions run this inside their transaction (pass `ctx.tx`). */
export async function meetVisibilityContext(
  v: Viewer,
  m: MeetVisibilityInput,
  q: Queryable = db,
): Promise<VisibilityCtx> {
  const projectId = projectIdOf(m);
  const [custom, team] = await Promise.all([
    m.audience.kind === "custom"
      ? q
          .select({ id: meetCustomAudience.memberId })
          .from(meetCustomAudience)
          .where(and(eq(meetCustomAudience.meetId, m.id), eq(meetCustomAudience.memberId, v.memberId)))
          .limit(1)
      : Promise.resolve([]),
    projectId
      ? q
          .select({ id: projectMembers.id })
          .from(projectMembers)
          .where(
            and(
              eq(projectMembers.projectId, projectId),
              eq(projectMembers.memberId, v.memberId),
              isNull(projectMembers.leftAt),
            ),
          )
          .limit(1)
      : Promise.resolve([]),
  ]);
  return { inCustomAudience: custom.length > 0, onProjectTeam: team.length > 0 };
}

export async function canViewMeetById(v: Viewer, meetId: string, q: Queryable = db): Promise<boolean> {
  const [m] = await q
    .select({ id: meets.id, type: meets.type, audience: meets.audience, projectId: meets.projectId })
    .from(meets)
    .where(eq(meets.id, meetId))
    .limit(1);
  if (!m) return false;
  return isMeetVisible(v, m, await meetVisibilityContext(v, m, q));
}

/** Batch form of the visibility context for lists: two queries however many meets. */
async function listContext(v: Viewer, rows: MeetVisibilityInput[]) {
  const [custom, projectIds] = await Promise.all([
    customAudienceFor(
      db,
      rows.filter((r) => r.audience.kind === "custom").map((r) => r.id),
      v.memberId,
    ),
    activeProjectIdsFor(db, v.memberId),
  ]);
  return (m: MeetVisibilityInput): VisibilityCtx => {
    const projectId = projectIdOf(m);
    return {
      inCustomAudience: custom.has(m.id),
      onProjectTeam: projectId !== null && projectIds.has(projectId),
    };
  };
}

/** Batch visibility for other DALs that list meets (attendance grid, excuse queue). Two queries total. */
export async function meetVisibilityFilter(
  v: Viewer,
  rows: MeetVisibilityInput[],
): Promise<(m: MeetVisibilityInput) => boolean> {
  const ctxFor = await listContext(v, rows);
  return (m) => isMeetVisible(v, m, ctxFor(m));
}

export type MeetMode = "online" | "offline" | "hybrid";
export type MeetStatus = "scheduled" | "completed" | "cancelled";

async function typeLabeller() {
  const { meetTypes } = await getSettings();
  const labels = new Map(meetTypes.map((t) => [t.key, t.label]));
  return (type: string) => labels.get(type) ?? type.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

/* ---------- Lists ---------- */

export type MeetListItem = {
  id: string;
  title: string;
  type: string;
  typeLabel: string;
  mode: MeetMode;
  startsAt: Date;
  endsAt: Date;
  location: string | null;
  meetLink: string | null;
  status: MeetStatus;
  /** Present count once attendance exists (visible to anyone who can see the meet). */
  headcount: number | null;
  myFlag: AttendanceFlag | null;
  expectedForMe: boolean;
};

export async function listMeets(
  viewer: Viewer,
  opts: { tab: "upcoming" | "past"; type?: string; now?: Date; limit?: number },
): Promise<MeetListItem[]> {
  if (!can(viewer, "meet.view")) return [];
  const now = opts.now ?? new Date();
  const conds = [opts.tab === "upcoming" ? gte(meets.endsAt, now) : lt(meets.endsAt, now)];
  if (opts.type) conds.push(eq(meets.type, opts.type));
  const rows = await db
    .select({
      id: meets.id,
      title: meets.title,
      type: meets.type,
      mode: meets.mode,
      startsAt: meets.startsAt,
      endsAt: meets.endsAt,
      location: meets.location,
      meetLink: meets.meetLink,
      status: meets.status,
      audience: meets.audience,
      projectId: meets.projectId,
    })
    .from(meets)
    .where(and(...conds))
    .orderBy(opts.tab === "upcoming" ? asc(meets.startsAt) : desc(meets.startsAt))
    .limit(opts.limit ?? 200);
  const ctxFor = await listContext(viewer, rows);
  const visible = rows.filter((r) => isMeetVisible(viewer, r, ctxFor(r)));
  const ids = visible.map((r) => r.id);
  const [heads, mine, label] = await Promise.all([
    ids.length
      ? db
          .select({ meetId: attendanceRecords.meetId, n: count() })
          .from(attendanceRecords)
          .where(and(inArray(attendanceRecords.meetId, ids), eq(attendanceRecords.status, "present")))
          .groupBy(attendanceRecords.meetId)
      : Promise.resolve([]),
    ids.length
      ? db
          .select({
            meetId: attendanceRecords.meetId,
            status: attendanceRecords.status,
            excuseStatus: attendanceRecords.excuseStatus,
          })
          .from(attendanceRecords)
          .where(and(inArray(attendanceRecords.meetId, ids), eq(attendanceRecords.memberId, viewer.memberId)))
      : Promise.resolve([]),
    typeLabeller(),
  ]);
  const headBy = new Map(heads.map((h) => [h.meetId, h.n]));
  const mineBy = new Map(mine.map((m) => [m.meetId, attendanceFlag(m.status, m.excuseStatus)]));
  return visible.map((r) => ({
    id: r.id,
    title: r.title,
    type: r.type,
    typeLabel: label(r.type),
    mode: r.mode,
    startsAt: r.startsAt,
    endsAt: r.endsAt,
    location: r.location,
    meetLink: r.meetLink,
    status: r.status,
    headcount: r.status === "completed" || headBy.has(r.id) ? (headBy.get(r.id) ?? 0) : null,
    myFlag: mineBy.get(r.id) ?? null,
    expectedForMe: isViewerExpected(viewer, r, ctxFor(r)),
  }));
}

/* ---------- Detail ---------- */

export type MeetDocument = { id: string; title: string; url: string; kind: string };

export type MeetDetail = {
  id: string;
  title: string;
  description: string | null;
  type: string;
  typeLabel: string;
  mode: MeetMode;
  startsAt: Date;
  endsAt: Date;
  location: string | null;
  meetLink: string | null;
  audience: Audience;
  projectTitle: string | null;
  customAudienceCount: number;
  countsTowardStats: boolean;
  presentThresholdMinutes: number | null;
  status: MeetStatus;
  finalizedAt: Date | null;
  createdBy: { id: string; name: string; avatarUrl: string | null } | null;
  minutes: { bodyMd: string; updatedAt: Date; updatedByName: string | null } | null;
  documents: MeetDocument[];
  headcount: number | null;
  expectedCount: number | null;
  expectedForMe: boolean;
  my: {
    recordId: string;
    flag: AttendanceFlag;
    excuseReason: string | null;
    excuseCategory: string | null;
    excuseReviewNote: string | null;
    canSubmitExcuse: boolean;
    windowClosesAt: Date;
  } | null;
  can: { edit: boolean; record: boolean; writeMinutes: boolean; viewAttendance: boolean };
};

export async function getMeet(viewer: Viewer, meetId: string, now = new Date()): Promise<MeetDetail | null> {
  const [m] = await db.select().from(meets).where(eq(meets.id, meetId)).limit(1);
  if (!m) return null;
  const ctx = await meetVisibilityContext(viewer, m);
  if (!isMeetVisible(viewer, m, ctx)) return null;
  const projectId = projectIdOf(m);
  const [settings, label, creator, minutes, documents, project, customCount, heads, mine] = await Promise.all(
    [
      getSettings(),
      typeLabeller(),
      m.createdBy
        ? db
            .select({ id: members.id, name: members.name, avatarUrl: members.avatarUrl })
            .from(members)
            .where(eq(members.id, m.createdBy))
            .limit(1)
        : Promise.resolve([]),
      db
        .select({ bodyMd: meetMinutes.bodyMd, updatedAt: meetMinutes.updatedAt, updatedByName: members.name })
        .from(meetMinutes)
        .leftJoin(members, eq(members.id, meetMinutes.updatedBy))
        .where(eq(meetMinutes.meetId, m.id))
        .limit(1),
      db
        .select({
          id: meetDocuments.id,
          title: meetDocuments.title,
          url: meetDocuments.url,
          kind: meetDocuments.kind,
        })
        .from(meetDocuments)
        .where(eq(meetDocuments.meetId, m.id))
        .orderBy(asc(meetDocuments.createdAt)),
      projectId
        ? db.select({ title: projects.title }).from(projects).where(eq(projects.id, projectId)).limit(1)
        : Promise.resolve([]),
      m.audience.kind === "custom"
        ? db.select({ n: count() }).from(meetCustomAudience).where(eq(meetCustomAudience.meetId, m.id))
        : Promise.resolve([{ n: 0 }]),
      db
        .select({
          present: sql<number>`count(*) filter (where ${attendanceRecords.status} = 'present')`.mapWith(
            Number,
          ),
          expected: sql<number>`count(*) filter (where ${attendanceRecords.expected})`.mapWith(Number),
          total: count(),
        })
        .from(attendanceRecords)
        .where(eq(attendanceRecords.meetId, m.id)),
      db
        .select()
        .from(attendanceRecords)
        .where(and(eq(attendanceRecords.meetId, m.id), eq(attendanceRecords.memberId, viewer.memberId)))
        .limit(1),
    ],
  );
  const head = heads[0];
  const rec = mine[0];
  const windowClosesAt = new Date(m.endsAt.getTime() + settings.excuseWindowDays * 86_400_000);
  return {
    id: m.id,
    title: m.title,
    description: m.description,
    type: m.type,
    typeLabel: label(m.type),
    mode: m.mode,
    startsAt: m.startsAt,
    endsAt: m.endsAt,
    location: m.location,
    meetLink: m.meetLink,
    audience: m.audience,
    projectTitle: project[0]?.title ?? null,
    customAudienceCount: customCount[0]?.n ?? 0,
    countsTowardStats: m.countsTowardStats,
    presentThresholdMinutes: m.presentThresholdMinutes,
    status: m.status,
    finalizedAt: m.finalizedAt,
    createdBy: creator[0] ?? null,
    minutes: minutes[0]?.bodyMd.trim() ? minutes[0] : null,
    documents,
    headcount: head && head.total > 0 ? head.present : m.status === "completed" ? 0 : null,
    expectedCount: head && head.total > 0 ? head.expected : null,
    expectedForMe: isViewerExpected(viewer, m, ctx),
    my: rec
      ? {
          recordId: rec.id,
          flag: attendanceFlag(rec.status, rec.excuseStatus),
          excuseReason: rec.excuseReason,
          excuseCategory: rec.excuseCategory,
          excuseReviewNote: rec.excuseReviewNote,
          canSubmitExcuse: canSubmitExcuse(viewer, rec, m, now, settings.excuseWindowDays),
          windowClosesAt,
        }
      : null,
    can: {
      edit: canEditMeet(viewer, m),
      record: can(viewer, "attendance.record"),
      writeMinutes: canWriteMinutes(viewer, m),
      viewAttendance: can(viewer, "attendance.view_all"),
    },
  };
}

/* ---------- Create / edit forms ---------- */

export type MeetFormValues = {
  id: string;
  title: string;
  description: string;
  type: string;
  mode: MeetMode;
  startsAt: Date;
  endsAt: Date;
  location: string;
  meetLink: string;
  audience: Audience;
  customMemberIds: string[];
  countsTowardStats: boolean;
  presentThresholdMinutes: number | null;
  status: MeetStatus;
};

export async function getMeetForEdit(viewer: Viewer, meetId: string): Promise<MeetFormValues | null> {
  const [m] = await db.select().from(meets).where(eq(meets.id, meetId)).limit(1);
  if (!m || !canEditMeet(viewer, m)) return null;
  if (!isMeetVisible(viewer, m, await meetVisibilityContext(viewer, m))) return null;
  const custom = await db
    .select({ id: meetCustomAudience.memberId })
    .from(meetCustomAudience)
    .where(eq(meetCustomAudience.meetId, m.id));
  return {
    id: m.id,
    title: m.title,
    description: m.description ?? "",
    type: m.type,
    mode: m.mode,
    startsAt: m.startsAt,
    endsAt: m.endsAt,
    location: m.location ?? "",
    meetLink: m.meetLink ?? "",
    audience: m.audience,
    customMemberIds: custom.map((c) => c.id),
    countsTowardStats: m.countsTowardStats,
    presentThresholdMinutes: m.presentThresholdMinutes,
    status: m.status,
  };
}

/** Meet types and active projects for the form. Member options come from the people DAL. */
export async function getMeetFormOptions(
  viewer: Viewer,
): Promise<{ meetTypes: { key: string; label: string }[]; projects: { id: string; title: string }[] }> {
  if (!can(viewer, "meet.create") && !can(viewer, "meet.manage_any")) return { meetTypes: [], projects: [] };
  const [{ meetTypes }, rows] = await Promise.all([
    getSettings(),
    db
      .select({ id: projects.id, title: projects.title })
      .from(projects)
      .where(inArray(projects.status, ["active", "paused"]))
      .orderBy(asc(projects.title)),
  ]);
  return { meetTypes, projects: rows };
}

/* ---------- Calendar export ---------- */

export async function getMeetCalendarData(viewer: Viewer, meetId: string) {
  const m = await getMeet(viewer, meetId);
  if (!m || m.status === "cancelled") return null;
  return {
    id: m.id,
    title: m.title,
    description: m.description,
    startsAt: m.startsAt,
    endsAt: m.endsAt,
    location: m.location,
    meetLink: m.meetLink,
  };
}

/* ---------- Home helpers (docs/08 §6) ---------- */

/** The next meet the viewer is *expected* at (not just able to see), ongoing ones included. */
export async function getUpNextMeet(
  viewer: Viewer,
  now = new Date(),
): Promise<{
  id: string;
  title: string;
  type: string;
  typeLabel: string;
  mode: MeetMode;
  startsAt: Date;
  endsAt: Date;
  location: string | null;
  meetLink: string | null;
} | null> {
  if (!can(viewer, "meet.view")) return null;
  const rows = await db
    .select({
      id: meets.id,
      title: meets.title,
      type: meets.type,
      mode: meets.mode,
      startsAt: meets.startsAt,
      endsAt: meets.endsAt,
      location: meets.location,
      meetLink: meets.meetLink,
      audience: meets.audience,
      projectId: meets.projectId,
    })
    .from(meets)
    .where(and(gt(meets.endsAt, now), eq(meets.status, "scheduled")))
    .orderBy(asc(meets.startsAt))
    .limit(25);
  const ctxFor = await listContext(viewer, rows);
  const next = rows.find(
    (r) => isMeetVisible(viewer, r, ctxFor(r)) && isViewerExpected(viewer, r, ctxFor(r)),
  );
  if (!next) return null;
  const label = await typeLabeller();
  return {
    id: next.id,
    title: next.title,
    type: next.type,
    typeLabel: label(next.type),
    mode: next.mode,
    startsAt: next.startsAt,
    endsAt: next.endsAt,
    location: next.location,
    meetLink: next.meetLink,
  };
}

/** "Missed X? Tell us why.": the viewer's own absences without a reason, while the window is open. */
export async function getExcuseNudges(
  viewer: Viewer,
  now = new Date(),
): Promise<{ recordId: string; meetId: string; meetTitle: string; endsAt: Date }[]> {
  if (!can(viewer, "attendance.excuse_submit")) return [];
  const { excuseWindowDays } = await getSettings();
  const since = new Date(now.getTime() - excuseWindowDays * 86_400_000);
  const rows = await db
    .select({
      recordId: attendanceRecords.id,
      meetId: meets.id,
      meetTitle: meets.title,
      endsAt: meets.endsAt,
    })
    .from(attendanceRecords)
    .innerJoin(meets, eq(meets.id, attendanceRecords.meetId))
    .where(
      and(
        eq(attendanceRecords.memberId, viewer.memberId),
        eq(attendanceRecords.status, "absent"),
        eq(attendanceRecords.excuseStatus, "none"),
        gte(meets.endsAt, since),
        ne(meets.status, "cancelled"),
      ),
    )
    .orderBy(desc(meets.endsAt));
  return rows;
}

/** "Run the society" counts for attendance people; null when the viewer has neither permission. */
export async function getAttendanceAdminQueue(
  viewer: Viewer,
  now = new Date(),
): Promise<{ pendingExcuses: number; meetsToFinalize: number } | null> {
  const review = can(viewer, "attendance.excuse_review");
  const record = can(viewer, "attendance.record");
  if (!review && !record) return null;
  const visibility = { id: meets.id, type: meets.type, audience: meets.audience, projectId: meets.projectId };
  const [excuses, toFinalize] = await Promise.all([
    review
      ? db
          .select(visibility)
          .from(attendanceRecords)
          .innerJoin(meets, eq(meets.id, attendanceRecords.meetId))
          .where(and(eq(attendanceRecords.excuseStatus, "pending"), eq(attendanceRecords.status, "absent")))
      : Promise.resolve([]),
    record
      ? db
          .select(visibility)
          .from(meets)
          .where(and(eq(meets.status, "scheduled"), lt(meets.endsAt, now)))
      : Promise.resolve([]),
  ]);
  // Count only what the viewer can open: project-team meets stay with their team (03 §5.2).
  const visible = await meetVisibilityFilter(viewer, [...excuses, ...toFinalize]);
  return {
    pendingExcuses: excuses.filter(visible).length,
    meetsToFinalize: toFinalize.filter(visible).length,
  };
}
