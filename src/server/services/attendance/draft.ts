import type { MatchCandidate, MatchMethod, RowMatch } from "./match";
import type { CandidateRow, IgnoredLine } from "./parse";

/**
 * The import draft (stored in attendance_imports.parsed) and the pure rules that turn it into the
 * review sections and, at commit, the records to write (docs/modules/02 §3.2–3.3). Keeping this pure
 * means the review screen and the commit can never disagree: both call resolveDraft().
 */

export type DurationVerdict = "ok" | "borderline" | "short";
export type AttendanceStatus = "present" | "absent";
export type RowDecision = { kind: "member"; memberId: string; remember: boolean } | { kind: "ignore" };

export type DraftRow = CandidateRow & {
  match: RowMatch | null;
  candidates: MatchCandidate[];
  verdict: DurationVerdict | null;
  decision: RowDecision | null;
  /** The reviewer's pick for borderline or short durations. */
  statusOverride: AttendanceStatus | null;
  /** Past-attendance CSV rows only (docs/modules/02 §6). */
  csv?: { meetTitle: string; meetDate: string; meetType: string; status: AttendanceStatus };
};

export type ImportDraft = {
  version: 1;
  parser: "freeText" | "meetReport" | "csv";
  thresholdMinutes: number | null;
  rows: DraftRow[];
  ignored: IgnoredLine[];
  warnings: string[];
  /** Members whose manually-marked records this import may overwrite (the reviewer said so). */
  overwrite: string[];
};

export type ExistingRecord = { memberId: string; status: AttendanceStatus; source: string };

export type AttentionReason = "unmatched" | "ambiguous" | "borderline";

export type ResolvedRow = DraftRow & {
  memberId: string | null;
  state: "attention" | "matched" | "merged" | "ignored";
  attention: AttentionReason | null;
  status: AttendanceStatus | null;
  method: MatchMethod | "manual" | null;
  extra: boolean;
  mergedInto: string | null;
};

export type FinalRecord = {
  memberId: string;
  status: AttendanceStatus;
  durationMinutes: number | null;
  expected: boolean;
};
export type Change = {
  memberId: string;
  from: AttendanceStatus;
  to: AttendanceStatus;
  manual: boolean;
  apply: boolean;
};

export type ResolvedDraft = {
  rows: ResolvedRow[];
  attention: ResolvedRow[];
  matched: ResolvedRow[];
  ignoredRows: ResolvedRow[];
  /** Expected but not found: they'll be marked absent. */
  absentees: string[];
  /** Everything this import would leave in place for the meet, after "keep manual edits". */
  records: FinalRecord[];
  /** Differences from records that already exist (re-imports). */
  changes: Change[];
  /** Records to actually write: new ones plus applied changes. Unchanged ones are left alone. */
  writes: FinalRecord[];
  summary: { present: number; absent: number; needYou: number };
};

/** Online present rule [Open C11 default]: duration ≥ max(minMinutes, fraction × length), unless set per meet. */
export function presentThresholdMinutes(
  meet: { startsAt: Date; endsAt: Date; presentThresholdMinutes: number | null },
  rule: { minMinutes: number; fraction: number },
): number {
  if (meet.presentThresholdMinutes !== null) return meet.presentThresholdMinutes;
  const length = Math.max(0, (meet.endsAt.getTime() - meet.startsAt.getTime()) / 60_000);
  return Math.ceil(Math.max(rule.minMinutes, rule.fraction * length));
}

/** At or over the threshold: present. Half to just under: a human picks. Below half: absent. */
export function durationVerdict(minutes: number | null, threshold: number | null): DurationVerdict | null {
  if (minutes === null || threshold === null) return null;
  if (minutes >= threshold) return "ok";
  if (minutes >= threshold / 2) return "borderline";
  return "short";
}

export function effectiveMember(row: DraftRow): string | null {
  if (row.decision?.kind === "ignore") return null;
  if (row.decision?.kind === "member") return row.decision.memberId;
  return row.match?.memberId ?? null;
}

export function resolveDraft(
  draft: ImportDraft,
  ctx: { expected: ReadonlySet<string>; existing: ReadonlyMap<string, ExistingRecord> },
): ResolvedDraft {
  const rows: ResolvedRow[] = draft.rows.map((r) => {
    const memberId = effectiveMember(r);
    const ignored = r.decision?.kind === "ignore";
    return {
      ...r,
      memberId,
      state: ignored ? "ignored" : memberId ? "matched" : "attention",
      attention: ignored || memberId ? null : r.candidates.length ? "ambiguous" : "unmatched",
      status: null,
      method: r.decision?.kind === "member" ? "manual" : (r.match?.method ?? null),
      extra: false,
      mergedInto: null,
    };
  });

  // One person on several rows (rejoined the call, typed twice): keep the longest duration.
  const byMember = new Map<string, ResolvedRow[]>();
  for (const r of rows)
    if (r.state === "matched" && r.memberId)
      byMember.set(r.memberId, [...(byMember.get(r.memberId) ?? []), r]);
  for (const group of byMember.values()) {
    const primary = group.reduce((best, r) =>
      (r.durationMinutes ?? -1) > (best.durationMinutes ?? -1) ? r : best,
    );
    for (const r of group) if (r !== primary) Object.assign(r, { state: "merged", mergedInto: primary.key });
  }

  const records = new Map<string, FinalRecord>();
  for (const r of rows) {
    if (r.state !== "matched" || !r.memberId) continue;
    const status: AttendanceStatus | null =
      r.statusOverride ?? (r.verdict === "short" ? "absent" : r.verdict === "borderline" ? null : "present");
    if (!status) {
      Object.assign(r, { state: "attention", attention: "borderline" });
      continue;
    }
    r.status = status;
    r.extra = !ctx.expected.has(r.memberId);
    // Someone outside the audience who barely showed up isn't recorded at all: they weren't expected.
    if (r.extra && status === "absent") continue;
    records.set(r.memberId, {
      memberId: r.memberId,
      status,
      durationMinutes: r.durationMinutes,
      expected: !r.extra,
    });
  }
  const pendingMembers = new Set(
    rows.filter((r) => r.state === "attention" && r.memberId).map((r) => r.memberId!),
  );
  const absentees: string[] = [];
  for (const id of ctx.expected) {
    if (records.has(id) || pendingMembers.has(id)) continue;
    absentees.push(id);
    records.set(id, { memberId: id, status: "absent", durationMinutes: null, expected: true });
  }

  // Re-imports: show every difference; never silently overwrite a manual edit (§3.3).
  const changes: Change[] = [];
  const writes: FinalRecord[] = [];
  for (const rec of records.values()) {
    const existing = ctx.existing.get(rec.memberId);
    if (!existing) {
      writes.push(rec);
      continue;
    }
    if (existing.status === rec.status) continue;
    const manual = existing.source === "manual";
    const apply = !manual || draft.overwrite.includes(rec.memberId);
    changes.push({ memberId: rec.memberId, from: existing.status, to: rec.status, manual, apply });
    if (apply) writes.push(rec);
    else rec.status = existing.status;
  }

  const final = [...records.values()];
  const attention = rows.filter((r) => r.state === "attention");
  return {
    rows,
    attention,
    matched: rows.filter((r) => r.state === "matched" || r.state === "merged"),
    ignoredRows: rows.filter((r) => r.state === "ignored"),
    absentees,
    records: final,
    changes,
    writes,
    summary: {
      present: final.filter((r) => r.status === "present").length,
      absent: final.filter((r) => r.status === "absent").length,
      needYou: attention.length,
    },
  };
}

/* ---------- Past attendance CSV ---------- */

export type MigrationGroup = {
  key: string;
  title: string;
  date: string;
  type: string;
  records: { memberId: string; status: AttendanceStatus }[];
};

export type ResolvedMigration = {
  rows: ResolvedRow[];
  attention: ResolvedRow[];
  ignoredRows: ResolvedRow[];
  groups: MigrationGroup[];
  summary: { meets: number; records: number; needYou: number };
};

export const migrationGroupKey = (c: NonNullable<DraftRow["csv"]>) =>
  `${c.meetDate}|${c.meetType}|${c.meetTitle.trim().toLowerCase()}`;

/** Each (title, date, type) becomes one historical meet; a person listed twice counts once (present wins). */
export function resolveMigrationDraft(draft: ImportDraft): ResolvedMigration {
  const rows: ResolvedRow[] = draft.rows.map((r) => {
    const memberId = effectiveMember(r);
    const ignored = r.decision?.kind === "ignore";
    return {
      ...r,
      memberId,
      state: ignored ? "ignored" : memberId ? "matched" : "attention",
      attention: ignored || memberId ? null : r.candidates.length ? "ambiguous" : "unmatched",
      status: r.csv?.status ?? null,
      method: r.decision?.kind === "member" ? "manual" : (r.match?.method ?? null),
      extra: false,
      mergedInto: null,
    };
  });
  const groups = new Map<string, MigrationGroup & { byMember: Map<string, AttendanceStatus> }>();
  for (const r of rows) {
    if (!r.csv) continue;
    const key = migrationGroupKey(r.csv);
    const g = groups.get(key) ?? {
      key,
      title: r.csv.meetTitle.trim(),
      date: r.csv.meetDate,
      type: r.csv.meetType,
      records: [],
      byMember: new Map(),
    };
    groups.set(key, g);
    if (r.state !== "matched" || !r.memberId) continue;
    const prev = g.byMember.get(r.memberId);
    if (prev) Object.assign(r, { state: "merged" });
    if (prev !== "present") g.byMember.set(r.memberId, r.csv.status);
  }
  const out = [...groups.values()]
    .map(({ byMember, ...g }) => ({
      ...g,
      records: [...byMember].map(([memberId, status]) => ({ memberId, status })),
    }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  const attention = rows.filter((r) => r.state === "attention");
  return {
    rows,
    attention,
    ignoredRows: rows.filter((r) => r.state === "ignored"),
    groups: out,
    summary: {
      meets: out.filter((g) => g.records.length).length,
      records: out.reduce((n, g) => n + g.records.length, 0),
      needYou: attention.length,
    },
  };
}
