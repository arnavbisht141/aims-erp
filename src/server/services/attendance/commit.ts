import "server-only";
import { and, count, eq, inArray, sql } from "drizzle-orm";
import type { Queryable } from "@/server/db";
import { attendanceRecords, auditLog, memberBadges } from "@/server/db/schema";
import { awardBadge, BADGE_CATALOG } from "@/server/services/badges";
import { notify } from "@/server/services/notify";
import type { AttendanceStatus, ExistingRecord, FinalRecord } from "./draft";

type AfterCommit = (fn: () => Promise<void>) => void;
type Source = "meet_report" | "text_import" | "manual" | "migration";

export async function existingRecords(
  q: Queryable,
  meetId: string,
): Promise<Map<string, ExistingRecord & { id: string; excuseStatus: string }>> {
  const rows = await q
    .select({
      id: attendanceRecords.id,
      memberId: attendanceRecords.memberId,
      status: attendanceRecords.status,
      source: attendanceRecords.source,
      excuseStatus: attendanceRecords.excuseStatus,
    })
    .from(attendanceRecords)
    .where(eq(attendanceRecords.meetId, meetId));
  return new Map(rows.map((r) => [r.memberId, r]));
}

/**
 * Upsert records for one meet (unique on meet + member, so re-running never duplicates) and write
 * one audit entry per changed record: who changed whose record, from what to what (docs/03 §7.5).
 * Returns who newly became absent or present, for nudges and badges.
 */
export async function writeAttendance(
  q: Queryable,
  input: {
    meetId: string;
    actorId: string | null;
    source: Source;
    importId: string | null;
    writes: readonly FinalRecord[];
    existing: ReadonlyMap<string, { id: string; status: AttendanceStatus }>;
  },
): Promise<{ newlyAbsent: string[]; newlyPresent: string[] }> {
  const writes = input.writes.filter((w) => input.existing.get(w.memberId)?.status !== w.status);
  if (writes.length === 0) return { newlyAbsent: [], newlyPresent: [] };
  const saved = await q
    .insert(attendanceRecords)
    .values(
      writes.map((w) => ({
        meetId: input.meetId,
        memberId: w.memberId,
        status: w.status,
        source: input.source,
        durationMinutes: w.durationMinutes,
        expected: w.expected,
        importId: input.importId,
        markedBy: input.actorId,
      })),
    )
    .onConflictDoUpdate({
      target: [attendanceRecords.meetId, attendanceRecords.memberId],
      set: {
        status: sql`excluded.status`,
        source: sql`excluded.source`,
        durationMinutes: sql`coalesce(excluded.duration_minutes, ${attendanceRecords.durationMinutes})`,
        expected: sql`excluded.expected`,
        importId: sql`excluded.import_id`,
        markedBy: sql`excluded.marked_by`,
        updatedAt: sql`now()`,
      },
    })
    .returning({
      id: attendanceRecords.id,
      memberId: attendanceRecords.memberId,
      status: attendanceRecords.status,
    });
  await q.insert(auditLog).values(
    saved.map((r) => {
      const before = input.existing.get(r.memberId);
      return {
        actorMemberId: input.actorId,
        action: before ? "attendance.update" : "attendance.create",
        entityType: "attendance_record",
        entityId: r.id,
        before: before ? { meetId: input.meetId, memberId: r.memberId, status: before.status } : null,
        after: { meetId: input.meetId, memberId: r.memberId, status: r.status, source: input.source },
      };
    }),
  );
  return {
    newlyAbsent: saved.filter((r) => r.status === "absent").map((r) => r.memberId),
    newlyPresent: saved.filter((r) => r.status === "present").map((r) => r.memberId),
  };
}

/** "Missed X? Tell us why." Only while the excuse window is still open (docs/modules/02 §4). */
export async function nudgeAbsentees(
  q: Queryable,
  input: {
    meet: { id: string; title: string; endsAt: Date };
    memberIds: readonly string[];
    actorId: string | null;
    now: Date;
    windowDays: number;
  },
  afterCommit?: AfterCommit,
): Promise<void> {
  if (!input.memberIds.length) return;
  if (input.now.getTime() > input.meet.endsAt.getTime() + input.windowDays * 86_400_000) return;
  await notify(
    q,
    {
      recipients: input.memberIds,
      type: "attendance.absent",
      title: `Missed ${input.meet.title}? Tell us why.`,
      body: "Takes 10 seconds.",
      link: `/meets/${input.meet.id}`,
      actorId: input.actorId,
      entity: { type: "meet", id: input.meet.id },
    },
    afterCommit,
  );
}

const SHOWED_UP = BADGE_CATALOG.find((b) => b.key === "showed_up");
export const SHOWED_UP_LEVELS: readonly number[] =
  SHOWED_UP && SHOWED_UP.rule && "levels" in SHOWED_UP.rule
    ? (SHOWED_UP.rule.levels as readonly number[])
    : [5, 10, 25, 50];

/** "Showed Up" at 5, 10, 25 and 50 meets attended, lifetime [D-028]. Idempotent; never streaks. */
export async function awardAttendanceMilestones(
  q: Queryable,
  memberIds: readonly string[],
  afterCommit?: AfterCommit,
): Promise<void> {
  const ids = [...new Set(memberIds)];
  if (!ids.length) return;
  const [counts, have] = await Promise.all([
    q
      .select({ memberId: attendanceRecords.memberId, n: count() })
      .from(attendanceRecords)
      .where(and(inArray(attendanceRecords.memberId, ids), eq(attendanceRecords.status, "present")))
      .groupBy(attendanceRecords.memberId),
    q
      .select({ memberId: memberBadges.memberId, level: memberBadges.level })
      .from(memberBadges)
      .where(and(inArray(memberBadges.memberId, ids), eq(memberBadges.badgeKey, "showed_up"))),
  ]);
  const owned = new Set(have.map((h) => `${h.memberId}:${h.level}`));
  for (const { memberId, n } of counts) {
    for (const level of SHOWED_UP_LEVELS) {
      if (n >= level && !owned.has(`${memberId}:${level}`))
        await awardBadge(q, { memberId, badgeKey: "showed_up", level }, afterCommit);
    }
  }
}
