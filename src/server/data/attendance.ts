import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, ne } from "drizzle-orm";
import type { Tier } from "@/lib/tiers";
import { assertCan, can, type Viewer } from "@/server/authz/access";
import { canSubmitExcuse } from "@/server/authz/policies";
import { academicYearEnd, resolveTier, yearOfStudy } from "@/server/authz/tier";
import { db } from "@/server/db";
import { attendanceImports, attendanceRecords, meets, members } from "@/server/db/schema";
import { resolveExpectedAudience } from "@/server/services/attendance/audience";
import { existingRecords } from "@/server/services/attendance/commit";
import {
  resolveDraft,
  resolveMigrationDraft,
  type AttentionReason,
  type AttendanceStatus,
  type DraftRow,
  type ImportDraft,
  type ResolvedRow,
  type RowDecision,
} from "@/server/services/attendance/draft";
import type { IgnoredLine } from "@/server/services/attendance/parse";
import {
  attendanceFlag,
  computeStats,
  FLAG_CODES,
  type AttendanceFlag,
  type AttendanceStats,
} from "@/server/services/attendance/stats";
import { canViewMeetById, getMeet, meetVisibilityFilter } from "./meets";
import { getSettings } from "./settings";

/**
 * Attendance DAL (docs/modules/02, privacy docs/03 §5.3):
 * - your own records and stats: always yours;
 * - others' present/absent and excuse flags: only with attendance.view_all;
 * - excuse reason text (and category, and the reviewer's note): only yours, or with
 *   attendance.excuse_view_reason. Data a viewer may not see is never selected into a response.
 */

type Person = { id: string; name: string; avatarUrl: string | null };

export type AttendanceRow = {
  recordId: string;
  member: Person;
  flag: AttendanceFlag;
  expected: boolean;
  durationMinutes: number | null;
  source: string;
  excuseReason: string | null;
  excuseCategory: string | null;
  excuseReviewNote: string | null;
  isSelf: boolean;
};

const canReadReason = (v: Viewer, memberId: string) =>
  memberId === v.memberId || can(v, "attendance.excuse_view_reason");

/** Who was at a meet. A viewer without attendance.view_all gets their own row only. Null if the meet isn't visible. */
export async function listAttendanceForMeet(viewer: Viewer, meetId: string): Promise<AttendanceRow[] | null> {
  if (!(await canViewMeetById(viewer, meetId))) return null;
  const all = can(viewer, "attendance.view_all");
  if (!all && !can(viewer, "attendance.view_own")) return [];
  const rows = await db
    .select({
      recordId: attendanceRecords.id,
      memberId: attendanceRecords.memberId,
      name: members.name,
      avatarUrl: members.avatarUrl,
      status: attendanceRecords.status,
      excuseStatus: attendanceRecords.excuseStatus,
      expected: attendanceRecords.expected,
      durationMinutes: attendanceRecords.durationMinutes,
      source: attendanceRecords.source,
      excuseReason: attendanceRecords.excuseReason,
      excuseCategory: attendanceRecords.excuseCategory,
      excuseReviewNote: attendanceRecords.excuseReviewNote,
    })
    .from(attendanceRecords)
    .innerJoin(members, eq(members.id, attendanceRecords.memberId))
    .where(
      and(
        eq(attendanceRecords.meetId, meetId),
        all ? undefined : eq(attendanceRecords.memberId, viewer.memberId),
      ),
    )
    .orderBy(asc(attendanceRecords.status), asc(members.name));
  return rows.map((r) => {
    const reason = canReadReason(viewer, r.memberId);
    return {
      recordId: r.recordId,
      member: { id: r.memberId, name: r.name, avatarUrl: r.avatarUrl },
      flag: attendanceFlag(r.status, r.excuseStatus),
      expected: r.expected,
      durationMinutes: r.durationMinutes,
      source: r.source,
      excuseReason: reason ? r.excuseReason : null,
      excuseCategory: reason ? r.excuseCategory : null,
      excuseReviewNote: reason ? r.excuseReviewNote : null,
      isSelf: r.memberId === viewer.memberId,
    };
  });
}

/* ---------- Own history and stats ---------- */

export type MyRecord = {
  recordId: string;
  meetId: string;
  meetTitle: string;
  type: string;
  startsAt: Date;
  endsAt: Date;
  flag: AttendanceFlag;
  expected: boolean;
  countsTowardStats: boolean;
  excuseReason: string | null;
  excuseCategory: string | null;
  excuseReviewNote: string | null;
  canSubmitExcuse: boolean;
};

async function recordsForMember(memberId: string) {
  return db
    .select({
      recordId: attendanceRecords.id,
      meetId: meets.id,
      meetTitle: meets.title,
      type: meets.type,
      startsAt: meets.startsAt,
      endsAt: meets.endsAt,
      countsTowardStats: meets.countsTowardStats,
      status: attendanceRecords.status,
      expected: attendanceRecords.expected,
      excuseStatus: attendanceRecords.excuseStatus,
      excuseReason: attendanceRecords.excuseReason,
      excuseCategory: attendanceRecords.excuseCategory,
      excuseReviewNote: attendanceRecords.excuseReviewNote,
      memberId: attendanceRecords.memberId,
    })
    .from(attendanceRecords)
    .innerJoin(meets, eq(meets.id, attendanceRecords.meetId))
    .where(and(eq(attendanceRecords.memberId, memberId), ne(meets.status, "cancelled")))
    .orderBy(desc(meets.startsAt));
}

/** "17 of 20 meets" plus a per-type breakdown and the history behind it. Always the viewer's own. */
export async function getMyAttendance(
  viewer: Viewer,
  now = new Date(),
): Promise<{ stats: AttendanceStats; records: MyRecord[]; windowDays: number }> {
  assertCan(viewer, "attendance.view_own");
  const [rows, settings] = await Promise.all([recordsForMember(viewer.memberId), getSettings()]);
  return {
    stats: computeStats(rows),
    windowDays: settings.excuseWindowDays,
    records: rows.map((r) => ({
      recordId: r.recordId,
      meetId: r.meetId,
      meetTitle: r.meetTitle,
      type: r.type,
      startsAt: r.startsAt,
      endsAt: r.endsAt,
      flag: attendanceFlag(r.status, r.excuseStatus),
      expected: r.expected,
      countsTowardStats: r.countsTowardStats,
      excuseReason: r.excuseReason,
      excuseCategory: r.excuseCategory,
      excuseReviewNote: r.excuseReviewNote,
      canSubmitExcuse: canSubmitExcuse(viewer, r, r, now, settings.excuseWindowDays),
    })),
  };
}

/** Someone's stats: themselves, or attendance.view_all holders. Never exposed on profiles (03 §5.1). */
export async function getMemberAttendanceStats(
  viewer: Viewer,
  memberId: string,
): Promise<AttendanceStats | null> {
  if (memberId !== viewer.memberId && !can(viewer, "attendance.view_all")) return null;
  return computeStats(await recordsForMember(memberId));
}

/* ---------- Excuse review queue ---------- */

export type PendingExcuse = {
  recordId: string;
  member: Person;
  meetId: string;
  meetTitle: string;
  meetEndsAt: Date;
  submittedAt: Date | null;
  /** Null unless the viewer may read reason text (attendance.excuse_view_reason). */
  reason: string | null;
  category: string | null;
};

export async function listPendingExcuses(viewer: Viewer): Promise<PendingExcuse[]> {
  assertCan(viewer, "attendance.excuse_review");
  const rows = await db
    .select({
      recordId: attendanceRecords.id,
      memberId: members.id,
      name: members.name,
      avatarUrl: members.avatarUrl,
      meetId: meets.id,
      meetTitle: meets.title,
      meetEndsAt: meets.endsAt,
      meetType: meets.type,
      audience: meets.audience,
      projectId: meets.projectId,
      submittedAt: attendanceRecords.excuseSubmittedAt,
      reason: attendanceRecords.excuseReason,
      category: attendanceRecords.excuseCategory,
    })
    .from(attendanceRecords)
    .innerJoin(members, eq(members.id, attendanceRecords.memberId))
    .innerJoin(meets, eq(meets.id, attendanceRecords.meetId))
    // Someone later marked present has nothing left to excuse.
    .where(and(eq(attendanceRecords.excuseStatus, "pending"), eq(attendanceRecords.status, "absent")))
    .orderBy(asc(attendanceRecords.excuseSubmittedAt));
  // Project-team meets stay with their team, council and honorable (03 §5.2), queue included.
  const asMeet = (r: (typeof rows)[number]) => ({
    id: r.meetId,
    type: r.meetType,
    audience: r.audience,
    projectId: r.projectId,
  });
  const visible = await meetVisibilityFilter(viewer, rows.map(asMeet));
  return rows
    .filter((r) => visible(asMeet(r)))
    .map((r) => {
      const reason = canReadReason(viewer, r.memberId);
      return {
        recordId: r.recordId,
        member: { id: r.memberId, name: r.name, avatarUrl: r.avatarUrl },
        meetId: r.meetId,
        meetTitle: r.meetTitle,
        meetEndsAt: r.meetEndsAt,
        submittedAt: r.submittedAt,
        reason: reason ? r.reason : null,
        category: reason ? r.category : null,
      };
    });
}

/* ---------- Council grid + CSV (docs/modules/02 §5) ---------- */

export type GridFilters = {
  tier?: Tier;
  year?: number;
  type?: string;
  below?: number;
  range?: "year" | "all";
};

export type AttendanceGrid = {
  meets: { id: string; title: string; type: string; startsAt: Date }[];
  rows: {
    member: Person & { tier: Tier; yearOfStudy: number | null };
    cells: Record<string, AttendanceFlag>;
    stats: Pick<AttendanceStats, "attended" | "expected" | "percent">;
  }[];
};

export async function getAttendanceGrid(
  viewer: Viewer,
  filters: GridFilters = {},
  now = new Date(),
): Promise<AttendanceGrid> {
  assertCan(viewer, "attendance.view_all");
  const { rollover } = await getSettings();
  const meetConds = [eq(meets.status, "completed")];
  if (filters.type) meetConds.push(eq(meets.type, filters.type));
  if ((filters.range ?? "year") === "year") {
    const E = academicYearEnd(now, rollover);
    meetConds.push(
      gte(meets.startsAt, new Date(Date.UTC(E - 1, rollover.month - 1, rollover.day) - 5.5 * 3_600_000)),
    );
  }
  const [allMeetRows, memberRows] = await Promise.all([
    db
      .select({
        id: meets.id,
        title: meets.title,
        type: meets.type,
        startsAt: meets.startsAt,
        countsTowardStats: meets.countsTowardStats,
        audience: meets.audience,
        projectId: meets.projectId,
      })
      .from(meets)
      .where(and(...meetConds))
      .orderBy(asc(meets.startsAt)),
    db
      .select({
        id: members.id,
        name: members.name,
        avatarUrl: members.avatarUrl,
        gradYear: members.gradYear,
        tierOverride: members.tierOverride,
        tierOverrideUntil: members.tierOverrideUntil,
      })
      .from(members)
      .where(eq(members.status, "active"))
      .orderBy(asc(members.name)),
  ]);
  // view_all covers everyone's records, not meets the viewer can't see (project-team meets, 03 §5.2).
  const visible = await meetVisibilityFilter(viewer, allMeetRows);
  const meetRows = allMeetRows.filter(visible);
  const people = memberRows
    .map((m) => ({
      id: m.id,
      name: m.name,
      avatarUrl: m.avatarUrl,
      tier: resolveTier(m, now, rollover),
      yearOfStudy: yearOfStudy(m.gradYear, now, rollover),
    }))
    .filter(
      (m) => (!filters.tier || m.tier === filters.tier) && (!filters.year || m.yearOfStudy === filters.year),
    );
  const meetIds = meetRows.map((m) => m.id);
  const records =
    meetIds.length && people.length
      ? await db
          .select({
            meetId: attendanceRecords.meetId,
            memberId: attendanceRecords.memberId,
            status: attendanceRecords.status,
            excuseStatus: attendanceRecords.excuseStatus,
            expected: attendanceRecords.expected,
          })
          .from(attendanceRecords)
          .where(
            and(
              inArray(attendanceRecords.meetId, meetIds),
              inArray(
                attendanceRecords.memberId,
                people.map((p) => p.id),
              ),
            ),
          )
      : [];
  const meetById = new Map(meetRows.map((m) => [m.id, m]));
  const byMember = new Map<string, typeof records>();
  for (const r of records) byMember.set(r.memberId, [...(byMember.get(r.memberId) ?? []), r]);
  const rows = people
    .map((p) => {
      const recs = byMember.get(p.id) ?? [];
      const cells: Record<string, AttendanceFlag> = {};
      for (const r of recs) cells[r.meetId] = attendanceFlag(r.status, r.excuseStatus);
      const s = computeStats(
        recs.map((r) => {
          const m = meetById.get(r.meetId)!;
          return {
            status: r.status,
            expected: r.expected,
            excuseStatus: r.excuseStatus,
            countsTowardStats: m.countsTowardStats,
            type: m.type,
          };
        }),
      );
      return { member: p, cells, stats: { attended: s.attended, expected: s.expected, percent: s.percent } };
    })
    .filter(
      (r) => filters.below === undefined || (r.stats.percent !== null && r.stats.percent < filters.below),
    );
  return {
    meets: meetRows.map((m) => ({ id: m.id, title: m.title, type: m.type, startsAt: m.startsAt })),
    rows,
  };
}

const csvCell = (v: string | number | null) => {
  let s = v === null ? "" : String(v);
  // Names and titles are user-written: a leading = + - @ would run as a formula in a spreadsheet (CSV injection).
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The grid as CSV: flags and counts only, never reason text. */
export async function getAttendanceCsv(viewer: Viewer, filters: GridFilters = {}): Promise<string> {
  const grid = await getAttendanceGrid(viewer, filters);
  const header = [
    "Member",
    "Year",
    ...grid.meets.map((m) => `${m.title} (${m.startsAt.toISOString().slice(0, 10)})`),
    "Attended",
    "Expected",
    "Percent",
  ];
  const lines = grid.rows.map((r) => [
    r.member.name,
    r.member.yearOfStudy ?? "",
    ...grid.meets.map((m) => (r.cells[m.id] ? FLAG_CODES[r.cells[m.id]!] : "")),
    r.stats.attended,
    r.stats.expected,
    r.stats.percent ?? "",
  ]);
  return [header, ...lines].map((row) => row.map((c) => csvCell(c)).join(",")).join("\n") + "\n";
}

/* ---------- Import review ---------- */

export type ReviewPerson = Person & { year: string };

export type ReviewRow = {
  key: string;
  line: number;
  raw: string;
  name: string | null;
  email: string | null;
  rollNo: string | null;
  durationMinutes: number | null;
  verdict: DraftRow["verdict"];
  state: ResolvedRow["state"];
  attention: AttentionReason | null;
  status: AttendanceStatus | null;
  method: ResolvedRow["method"];
  score: number | null;
  extra: boolean;
  mergedInto: string | null;
  member: Person | null;
  candidates: (Person & { score: number })[];
  decision: RowDecision | null;
  statusOverride: AttendanceStatus | null;
  csv: DraftRow["csv"] | null;
};

export type ImportReview = {
  importId: string;
  status: "draft" | "committed" | "discarded";
  source: "meet_pdf" | "text" | "csv_migration";
  fileName: string | null;
  createdAt: Date;
  createdByName: string | null;
  committedAt: Date | null;
  meet: { id: string; title: string; startsAt: Date; endsAt: Date; mode: string; status: string } | null;
  thresholdMinutes: number | null;
  warnings: string[];
  attention: ReviewRow[];
  matched: ReviewRow[];
  absentees: Person[];
  ignoredRows: ReviewRow[];
  ignoredLines: IgnoredLine[];
  changes: {
    member: Person;
    from: AttendanceStatus;
    to: AttendanceStatus;
    manual: boolean;
    apply: boolean;
  }[];
  groups: { key: string; title: string; date: string; type: string; present: number; absent: number }[];
  summary: { present: number; absent: number; needYou: number; meets?: number };
  people: ReviewPerson[];
};

function yearText(gradYear: number, now: Date, rollover: { month: number; day: number }) {
  const y = yearOfStudy(gradYear, now, rollover);
  return y === null ? "Alumni" : `${y}${["st", "nd", "rd"][y - 1] ?? "th"} year`;
}

/**
 * Everything the review screen needs, resolved with the same pure rules the commit uses, so what
 * the reviewer sees is exactly what gets written. attendance.record (or data.import for CSVs).
 */
export async function getImportReview(
  viewer: Viewer,
  importId: string,
  now = new Date(),
): Promise<ImportReview | null> {
  const [imp] = await db
    .select({
      id: attendanceImports.id,
      meetId: attendanceImports.meetId,
      source: attendanceImports.source,
      fileName: attendanceImports.fileName,
      parsed: attendanceImports.parsed,
      status: attendanceImports.status,
      createdAt: attendanceImports.createdAt,
      committedAt: attendanceImports.committedAt,
      createdByName: members.name,
    })
    .from(attendanceImports)
    .leftJoin(members, eq(members.id, attendanceImports.createdBy))
    .where(eq(attendanceImports.id, importId))
    .limit(1);
  if (!imp) return null;
  if (!can(viewer, imp.source === "csv_migration" ? "data.import" : "attendance.record")) return null;
  const draft = imp.parsed as ImportDraft;
  const settings = await getSettings();

  const peopleRows = await db
    .select({ id: members.id, name: members.name, avatarUrl: members.avatarUrl, gradYear: members.gradYear })
    .from(members)
    .where(ne(members.status, "inactive"))
    .orderBy(asc(members.name));
  const people = new Map(peopleRows.map((p) => [p.id, { id: p.id, name: p.name, avatarUrl: p.avatarUrl }]));
  const person = (id: string | null) =>
    id ? (people.get(id) ?? { id, name: "Removed member", avatarUrl: null }) : null;
  const toView = (r: ResolvedRow): ReviewRow => ({
    key: r.key,
    line: r.line,
    raw: r.raw,
    name: r.name,
    email: r.email,
    rollNo: r.rollNo,
    durationMinutes: r.durationMinutes,
    verdict: r.verdict,
    state: r.state,
    attention: r.attention,
    status: r.status,
    method: r.method,
    score: r.match?.score ?? null,
    extra: r.extra,
    mergedInto: r.mergedInto,
    member: person(r.memberId),
    candidates: r.candidates.flatMap((c) => {
      const p = people.get(c.memberId);
      return p ? [{ ...p, score: c.score }] : [];
    }),
    decision: r.decision,
    statusOverride: r.statusOverride,
    csv: r.csv ?? null,
  });
  const base = {
    importId: imp.id,
    status: imp.status,
    source: imp.source,
    fileName: imp.fileName,
    createdAt: imp.createdAt,
    createdByName: imp.createdByName,
    committedAt: imp.committedAt,
    thresholdMinutes: draft.thresholdMinutes,
    warnings: draft.warnings,
    ignoredLines: draft.ignored,
    people: peopleRows.map((p) => ({
      id: p.id,
      name: p.name,
      avatarUrl: p.avatarUrl,
      year: yearText(p.gradYear, now, settings.rollover),
    })),
  };

  if (imp.source === "csv_migration" || !imp.meetId) {
    const res = resolveMigrationDraft(draft);
    return {
      ...base,
      meet: null,
      attention: res.attention.map(toView),
      matched: res.rows.filter((r) => r.state === "matched" || r.state === "merged").map(toView),
      absentees: [],
      ignoredRows: res.ignoredRows.map(toView),
      changes: [],
      groups: res.groups.map((g) => ({
        key: g.key,
        title: g.title,
        date: g.date,
        type: g.type,
        present: g.records.filter((r) => r.status === "present").length,
        absent: g.records.filter((r) => r.status === "absent").length,
      })),
      summary: {
        present: res.groups.reduce((n, g) => n + g.records.filter((r) => r.status === "present").length, 0),
        absent: res.groups.reduce((n, g) => n + g.records.filter((r) => r.status === "absent").length, 0),
        needYou: res.summary.needYou,
        meets: res.summary.meets,
      },
    };
  }

  const meet = await getMeet(viewer, imp.meetId, now);
  if (!meet) return null;
  const [expected, existing] = await Promise.all([
    resolveExpectedAudience(
      db,
      { id: meet.id, audience: meet.audience, startsAt: meet.startsAt, endsAt: meet.endsAt },
      settings.rollover,
    ),
    existingRecords(db, meet.id),
  ]);
  const res = resolveDraft(draft, { expected, existing });
  return {
    ...base,
    meet: {
      id: meet.id,
      title: meet.title,
      startsAt: meet.startsAt,
      endsAt: meet.endsAt,
      mode: meet.mode,
      status: meet.status,
    },
    attention: res.attention.map(toView),
    matched: res.matched.map(toView),
    absentees: res.absentees.map((id) => person(id)!).sort((a, b) => a.name.localeCompare(b.name)),
    ignoredRows: res.ignoredRows.map(toView),
    changes: res.changes.map((c) => ({
      member: person(c.memberId)!,
      from: c.from,
      to: c.to,
      manual: c.manual,
      apply: c.apply,
    })),
    groups: [],
    summary: res.summary,
  };
}

export type ImportListItem = {
  id: string;
  source: string;
  status: string;
  createdAt: Date;
  createdByName: string | null;
  fileName: string | null;
};

export async function listImportsForMeet(viewer: Viewer, meetId: string): Promise<ImportListItem[]> {
  if (!can(viewer, "attendance.record") || !(await canViewMeetById(viewer, meetId))) return [];
  return db
    .select({
      id: attendanceImports.id,
      source: attendanceImports.source,
      status: attendanceImports.status,
      createdAt: attendanceImports.createdAt,
      createdByName: members.name,
      fileName: attendanceImports.fileName,
    })
    .from(attendanceImports)
    .leftJoin(members, eq(members.id, attendanceImports.createdBy))
    .where(eq(attendanceImports.meetId, meetId))
    .orderBy(desc(attendanceImports.createdAt))
    .limit(20);
}

export async function listMigrationImports(viewer: Viewer): Promise<ImportListItem[]> {
  if (!can(viewer, "data.import")) return [];
  return db
    .select({
      id: attendanceImports.id,
      source: attendanceImports.source,
      status: attendanceImports.status,
      createdAt: attendanceImports.createdAt,
      createdByName: members.name,
      fileName: attendanceImports.fileName,
    })
    .from(attendanceImports)
    .leftJoin(members, eq(members.id, attendanceImports.createdBy))
    .where(and(eq(attendanceImports.source, "csv_migration"), isNull(attendanceImports.meetId)))
    .orderBy(desc(attendanceImports.createdAt))
    .limit(20);
}

/* ---------- Manual marking (docs/modules/02 §3.4) ---------- */

export type MarkingRow = Person & {
  year: string;
  expected: boolean;
  status: AttendanceStatus | null;
  source: string | null;
};

export async function getManualMarking(
  viewer: Viewer,
  meetId: string,
  now = new Date(),
): Promise<{
  meet: { id: string; title: string; startsAt: Date; status: string };
  rows: MarkingRow[];
} | null> {
  if (!can(viewer, "attendance.record")) return null;
  const meet = await getMeet(viewer, meetId, now);
  if (!meet) return null;
  const { rollover } = await getSettings();
  const [expected, existing] = await Promise.all([
    resolveExpectedAudience(
      db,
      { id: meet.id, audience: meet.audience, startsAt: meet.startsAt, endsAt: meet.endsAt },
      rollover,
    ),
    existingRecords(db, meet.id),
  ]);
  const ids = [...new Set([...expected, ...existing.keys()])];
  const people = ids.length
    ? await db
        .select({
          id: members.id,
          name: members.name,
          avatarUrl: members.avatarUrl,
          gradYear: members.gradYear,
        })
        .from(members)
        .where(inArray(members.id, ids))
        .orderBy(asc(members.name))
    : [];
  return {
    meet: { id: meet.id, title: meet.title, startsAt: meet.startsAt, status: meet.status },
    rows: people.map((p) => ({
      id: p.id,
      name: p.name,
      avatarUrl: p.avatarUrl,
      year: yearText(p.gradYear, now, rollover),
      expected: expected.has(p.id),
      status: existing.get(p.id)?.status ?? null,
      source: existing.get(p.id)?.source ?? null,
    })),
  };
}
