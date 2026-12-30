import { describe, expect, it } from "vitest";
import { buildIcs, googleCalendarUrl } from "@/features/meets/calendar";
import {
  durationVerdict,
  presentThresholdMinutes,
  resolveDraft,
  resolveMigrationDraft,
  type DraftRow,
  type ExistingRecord,
  type ImportDraft,
} from "@/server/services/attendance/draft";
import { attendanceFlag, computeStats } from "@/server/services/attendance/stats";

let n = 0;
function row(p: Partial<DraftRow> & { memberId?: string | null }): DraftRow {
  n++;
  const { memberId, ...rest } = p;
  return {
    key: `L${n}`,
    line: n,
    raw: `raw ${n}`,
    name: `Name ${n}`,
    email: null,
    rollNo: null,
    durationMinutes: null,
    match: memberId ? { memberId, method: "name", score: 1 } : null,
    candidates: [],
    verdict: null,
    decision: null,
    statusOverride: null,
    ...rest,
  };
}

const draft = (rows: DraftRow[], extra: Partial<ImportDraft> = {}): ImportDraft => ({
  version: 1,
  parser: "freeText",
  thresholdMinutes: 30,
  rows,
  ignored: [],
  warnings: [],
  overwrite: [],
  ...extra,
});

const none = new Map<string, ExistingRecord>();

describe("present threshold [Open C11 default]", () => {
  it("is max(10 min, 50% of the meet), unless set per meet", () => {
    const start = new Date("2027-01-10T12:00:00Z");
    expect(
      presentThresholdMinutes(
        { startsAt: start, endsAt: new Date(start.getTime() + 90 * 60_000), presentThresholdMinutes: null },
        { minMinutes: 10, fraction: 0.5 },
      ),
    ).toBe(45);
    expect(
      presentThresholdMinutes(
        { startsAt: start, endsAt: new Date(start.getTime() + 15 * 60_000), presentThresholdMinutes: null },
        { minMinutes: 10, fraction: 0.5 },
      ),
    ).toBe(10);
    expect(
      presentThresholdMinutes(
        { startsAt: start, endsAt: start, presentThresholdMinutes: 25 },
        { minMinutes: 10, fraction: 0.5 },
      ),
    ).toBe(25);
  });

  it("present at or over, borderline from half, absent below half", () => {
    expect(durationVerdict(30, 30)).toBe("ok");
    expect(durationVerdict(15, 30)).toBe("borderline");
    expect(durationVerdict(14, 30)).toBe("short");
    expect(durationVerdict(null, 30)).toBeNull();
  });
});

describe("resolveDraft (review = commit)", () => {
  it("merges one person on two rows, keeping the longest duration", () => {
    const res = resolveDraft(
      draft([
        row({ memberId: "a", durationMinutes: 20, verdict: "borderline" }),
        row({ memberId: "a", durationMinutes: 50, verdict: "ok" }),
      ]),
      {
        expected: new Set(["a"]),
        existing: none,
      },
    );
    expect(res.matched.filter((r) => r.state === "merged")).toHaveLength(1);
    expect(res.records).toEqual([{ memberId: "a", status: "present", durationMinutes: 50, expected: true }]);
    expect(res.summary).toEqual({ present: 1, absent: 0, needYou: 0 });
  });

  it("puts unmatched, ambiguous and borderline rows in needs-attention and holds them out of absentees", () => {
    const res = resolveDraft(
      draft([
        row({}),
        row({
          candidates: [
            { memberId: "b", score: 0.8 },
            { memberId: "c", score: 0.78 },
          ],
        }),
        row({ memberId: "d", durationMinutes: 20, verdict: "borderline" }),
      ]),
      { expected: new Set(["b", "c", "d", "e"]), existing: none },
    );
    expect(res.attention.map((r) => r.attention)).toEqual(["unmatched", "ambiguous", "borderline"]);
    // d is pending a pick, so not auto-absent; b, c and e are expected and not found.
    expect(res.absentees.sort()).toEqual(["b", "c", "e"]);
    expect(res.summary.needYou).toBe(3);
  });

  it("applies reviewer decisions: pick, ignore, status override", () => {
    const rows = [
      row({ decision: { kind: "member", memberId: "b", remember: true } }),
      row({ memberId: "x", decision: { kind: "ignore" } }),
      row({ memberId: "d", durationMinutes: 20, verdict: "borderline", statusOverride: "present" }),
      row({ memberId: "e", durationMinutes: 3, verdict: "short" }),
    ];
    const res = resolveDraft(draft(rows), { expected: new Set(["b", "d", "e"]), existing: none });
    expect(res.summary).toEqual({ present: 2, absent: 1, needYou: 0 });
    expect(res.ignoredRows).toHaveLength(1);
    expect(res.matched.find((r) => r.memberId === "b")?.method).toBe("manual");
    expect(res.records.find((r) => r.memberId === "e")?.status).toBe("absent");
  });

  it("records extras as present but not expected, and drops extras who barely showed", () => {
    const res = resolveDraft(
      draft([row({ memberId: "z" }), row({ memberId: "y", durationMinutes: 2, verdict: "short" })]),
      {
        expected: new Set(),
        existing: none,
      },
    );
    expect(res.records).toEqual([
      { memberId: "z", status: "present", durationMinutes: null, expected: false },
    ]);
    expect(res.matched.find((r) => r.memberId === "z")?.extra).toBe(true);
  });

  it("never silently overwrites a manual edit; overwrites when told to", () => {
    const existing = new Map<string, ExistingRecord>([
      ["a", { memberId: "a", status: "present", source: "manual" }],
      ["b", { memberId: "b", status: "present", source: "text_import" }],
      ["c", { memberId: "c", status: "present", source: "manual" }],
    ]);
    const res = resolveDraft(draft([row({ memberId: "c" })]), {
      expected: new Set(["a", "b", "c"]),
      existing,
    });
    expect(res.changes).toEqual([
      { memberId: "a", from: "present", to: "absent", manual: true, apply: false },
      { memberId: "b", from: "present", to: "absent", manual: false, apply: true },
    ]);
    expect(res.writes.map((w) => w.memberId)).toEqual(["b"]);
    expect(res.records.find((r) => r.memberId === "a")?.status).toBe("present");

    const forced = resolveDraft(draft([row({ memberId: "c" })], { overwrite: ["a"] }), {
      expected: new Set(["a", "b", "c"]),
      existing,
    });
    expect(forced.writes.map((w) => w.memberId).sort()).toEqual(["a", "b"]);
  });

  it("a re-import of the same list writes nothing", () => {
    const existing = new Map<string, ExistingRecord>([
      ["a", { memberId: "a", status: "present", source: "text_import" }],
      ["b", { memberId: "b", status: "absent", source: "text_import" }],
    ]);
    const res = resolveDraft(draft([row({ memberId: "a" })]), { expected: new Set(["a", "b"]), existing });
    expect(res.writes).toEqual([]);
    expect(res.changes).toEqual([]);
  });
});

describe("migration drafts", () => {
  it("groups rows into meets and counts a person once (present wins)", () => {
    const csv = (title: string, status: "present" | "absent") => ({
      meetTitle: title,
      meetDate: "2026-09-12",
      meetType: "gbm",
      status,
    });
    const res = resolveMigrationDraft(
      draft(
        [
          row({ memberId: "a", csv: csv("GBM 4", "absent") }),
          row({ memberId: "a", csv: csv("GBM 4", "present") }),
          row({ memberId: "b", csv: csv("GBM 4", "absent") }),
          row({ csv: csv("GBM 5", "present") }),
        ],
        { parser: "csv" },
      ),
    );
    const gbm4 = res.groups.find((g) => g.title === "GBM 4")!;
    expect(gbm4.records.sort((x, y) => x.memberId.localeCompare(y.memberId))).toEqual([
      { memberId: "a", status: "present" },
      { memberId: "b", status: "absent" },
    ]);
    expect(res.summary).toEqual({ meets: 1, records: 2, needYou: 1 });
  });
});

describe("stats (docs/modules/02 §5)", () => {
  const rec = (
    status: string,
    extra: Partial<{
      expected: boolean;
      excuseStatus: string;
      countsTowardStats: boolean;
      type: string;
    }> = {},
  ) => ({
    status,
    expected: true,
    excuseStatus: "none",
    countsTowardStats: true,
    type: "gbm",
    ...extra,
  });

  it("is attended / expected, with accepted excuses out of the denominator", () => {
    const s = computeStats([
      rec("present"),
      rec("present", { type: "workshop" }),
      rec("absent"),
      rec("absent", { excuseStatus: "accepted" }),
      rec("absent", { excuseStatus: "pending" }),
      rec("present", { countsTowardStats: false }),
      rec("present", { expected: false }),
    ]);
    expect(s).toMatchObject({ attended: 2, expected: 4, percent: 50, excused: 1, extras: 1 });
    expect(s.byType).toEqual([
      { type: "gbm", attended: 1, expected: 3 },
      { type: "workshop", attended: 1, expected: 1 },
    ]);
  });

  it("flags follow D-014", () => {
    expect(attendanceFlag("present", "pending")).toBe("present");
    expect(attendanceFlag("absent", "none")).toBe("absent_none");
    expect(attendanceFlag("absent", "accepted")).toBe("absent_accepted");
  });
});

describe("add to calendar", () => {
  const meet = {
    id: "11111111-1111-1111-1111-111111111111",
    title: "Workshop: PyTorch, from scratch",
    description: "Bring a laptop; we start sharp.",
    startsAt: new Date("2027-01-14T13:00:00Z"),
    endsAt: new Date("2027-01-14T14:30:00Z"),
    location: "SPS-12",
    meetLink: null,
  };

  it("builds a valid, escaped VEVENT in UTC", () => {
    const ics = buildIcs(meet, "https://aims.example.com/meets/1", new Date("2027-01-01T00:00:00Z"));
    expect(ics).toContain("DTSTART:20270114T130000Z");
    expect(ics).toContain("DTEND:20270114T143000Z");
    expect(ics).toContain("SUMMARY:Workshop: PyTorch\\, from scratch");
    expect(ics).toContain("LOCATION:SPS-12");
    expect(ics.split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });

  it("builds a Google Calendar template link", () => {
    const url = new URL(googleCalendarUrl(meet, "https://aims.example.com/meets/1"));
    expect(url.searchParams.get("dates")).toBe("20270114T130000Z/20270114T143000Z");
    expect(url.searchParams.get("text")).toBe(meet.title);
  });
});
