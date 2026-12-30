import { describe, expect, it } from "vitest";
import { dueLine } from "@/features/learning/status";
import { countProgress } from "@/lib/schemas/learning";
import { sortLearners, type LearnerRow } from "@/server/data/learning";

describe("countProgress (module 08: completed ÷ total, rounded; 0 when nothing is assigned)", () => {
  it("is 0 with nothing assigned", () => {
    expect(countProgress([])).toEqual({ total: 0, not_started: 0, in_progress: 0, completed: 0, percent: 0 });
  });

  it("rounds to a whole percentage and counts each status", () => {
    expect(countProgress(["completed", "in_progress", "not_started"])).toMatchObject({
      total: 3,
      completed: 1,
      in_progress: 1,
      not_started: 1,
      percent: 33,
    });
    expect(countProgress(["completed", "completed", "not_started"]).percent).toBe(67);
    expect(countProgress(["completed"]).percent).toBe(100);
  });
});

function row(
  name: string,
  statuses: ("not_started" | "in_progress" | "completed")[],
  lastActivity: Date | null,
  needsNudge: boolean,
): LearnerRow {
  return {
    member: { id: name, name, avatarUrl: null, tier: "member", yearOfStudy: 1 },
    progress: countProgress(statuses),
    lastActivity,
    stale: false,
    needsNudge,
    entries: [],
  };
}

describe("sortLearners", () => {
  const a = row("Aditi", ["completed", "completed"], new Date("2026-12-29"), false);
  const b = row("Bilal", ["not_started", "not_started"], new Date("2026-11-01"), true);
  const c = row("Chitra", [], null, false);
  const d = row("Dhruv", ["completed", "not_started", "not_started"], new Date("2026-12-28"), true);

  it("'needs a nudge' puts flagged people first, lowest progress first, empty lists last", () => {
    expect(sortLearners([a, c, d, b], "nudge").map((r) => r.member.name)).toEqual([
      "Bilal",
      "Dhruv",
      "Aditi",
      "Chitra",
    ]);
  });

  it("sorts by progress, activity and name", () => {
    expect(sortLearners([b, c, d, a], "progress").map((r) => r.member.name)).toEqual([
      "Aditi",
      "Dhruv",
      "Bilal",
      "Chitra",
    ]);
    expect(sortLearners([b, c, d, a], "activity").map((r) => r.member.name)).toEqual([
      "Aditi",
      "Dhruv",
      "Bilal",
      "Chitra",
    ]);
    expect(sortLearners([d, c, b, a], "name").map((r) => r.member.name)).toEqual([
      "Aditi",
      "Bilal",
      "Chitra",
      "Dhruv",
    ]);
  });
});

describe("dueLine (supportive, never alarmist)", () => {
  it("speaks in days near the date and in dates otherwise", () => {
    expect(dueLine(null, "2026-12-30", false)).toBeNull();
    expect(dueLine("2026-12-30", "2026-12-30", false)).toBe("Due today");
    expect(dueLine("2026-12-31", "2026-12-30", false)).toBe("Due tomorrow");
    expect(dueLine("2027-01-03", "2026-12-30", false)).toBe("Due in 4 days");
    expect(dueLine("2027-02-14", "2026-12-30", false)).toBe("Due 14 Feb");
    expect(dueLine("2026-12-20", "2026-12-30", false)).toBe("Was due 20 Dec");
    expect(dueLine("2026-12-20", "2026-12-30", true)).toBe("Due 20 Dec");
  });
});
