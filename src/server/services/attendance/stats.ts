/**
 * Attendance display flags (D-014) and stats (docs/modules/02 §5). Pure, shared by the DAL, CSV
 * export and tests. Stats never include streaks [D-028].
 */

export type AttendanceFlag =
  "present" | "absent_accepted" | "absent_pending" | "absent_rejected" | "absent_none";

export function attendanceFlag(status: string, excuseStatus: string): AttendanceFlag {
  if (status === "present") return "present";
  if (excuseStatus === "accepted") return "absent_accepted";
  if (excuseStatus === "pending") return "absent_pending";
  if (excuseStatus === "rejected") return "absent_rejected";
  return "absent_none";
}

/** Short codes for CSV cells and the desktop grid. Never the reason text. */
export const FLAG_CODES: Record<AttendanceFlag, string> = {
  present: "P",
  absent_accepted: "A (reason accepted)",
  absent_pending: "A (reason pending)",
  absent_rejected: "A (reason rejected)",
  absent_none: "A",
};

export type StatRecord = {
  status: string;
  expected: boolean;
  excuseStatus: string;
  countsTowardStats: boolean;
  type: string;
};

export type TypeStat = { type: string; attended: number; expected: number };
export type AttendanceStats = {
  attended: number;
  expected: number;
  percent: number | null;
  /** Absences with an accepted reason: left out of the denominator. */
  excused: number;
  /** Present at meets they weren't expected at. Nice, but outside the stats. */
  extras: number;
  byType: TypeStat[];
};

/**
 * attended / expected for meets that count toward stats. Accepted excuses leave the denominator;
 * records exist only from a member's join date on, so later joiners are never penalised.
 */
export function computeStats(records: readonly StatRecord[]): AttendanceStats {
  let attended = 0;
  let expected = 0;
  let excused = 0;
  let extras = 0;
  const byType = new Map<string, TypeStat>();
  for (const r of records) {
    if (!r.countsTowardStats) continue;
    if (!r.expected) {
      if (r.status === "present") extras++;
      continue;
    }
    if (r.status === "absent" && r.excuseStatus === "accepted") {
      excused++;
      continue;
    }
    const t = byType.get(r.type) ?? { type: r.type, attended: 0, expected: 0 };
    byType.set(r.type, t);
    expected++;
    t.expected++;
    if (r.status === "present") {
      attended++;
      t.attended++;
    }
  }
  return {
    attended,
    expected,
    percent: expected ? Math.round((attended / expected) * 100) : null,
    excused,
    extras,
    byType: [...byType.values()].sort((a, b) => b.expected - a.expected),
  };
}
