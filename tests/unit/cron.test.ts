import { describe, expect, it } from "vitest";
import { showedUpLevel } from "@/server/services/cron/badges";
import { digestSubject } from "@/server/services/cron/digest";
import { reminderStage } from "@/server/services/cron/reminders";
import { calendarDaysUntil } from "@/server/services/cron/shared";

describe("calendarDaysUntil (IST calendar days)", () => {
  const now = new Date("2026-12-30T17:00:00Z"); // 10:30 pm IST, 30 Dec
  it("counts IST dates, not 24-hour blocks", () => {
    expect(calendarDaysUntil(new Date("2026-12-30T18:00:00Z"), now)).toBe(0); // 11:30 pm IST same day
    expect(calendarDaysUntil(new Date("2026-12-30T18:31:00Z"), now)).toBe(1); // 12:01 am IST, 31 Dec
    expect(calendarDaysUntil(new Date("2027-01-02T05:00:00Z"), now)).toBe(3);
  });
});

describe("reminderStage", () => {
  const now = new Date("2026-12-30T06:30:00Z");
  it("is 3d two or three days out, 1d on the last day or the one before, nothing otherwise", () => {
    expect(reminderStage(new Date("2027-01-02T12:00:00Z"), now)).toBe("3d");
    expect(reminderStage(new Date("2027-01-01T12:00:00Z"), now)).toBe("3d");
    expect(reminderStage(new Date("2026-12-31T12:00:00Z"), now)).toBe("1d");
    expect(reminderStage(new Date("2026-12-30T12:00:00Z"), now)).toBe("1d");
    expect(reminderStage(new Date("2027-01-04T12:00:00Z"), now)).toBeNull();
    expect(reminderStage(new Date("2026-12-30T06:00:00Z"), now)).toBeNull(); // already closed
  });
});

describe("showedUpLevel", () => {
  it("returns the highest milestone reached, lifetime count only", () => {
    expect([0, 4, 5, 9, 10, 24, 25, 49, 50, 300].map(showedUpLevel)).toEqual([
      0, 0, 5, 5, 10, 10, 25, 25, 50, 50,
    ]);
  });
});

describe("digestSubject", () => {
  it("reads naturally", () => {
    expect(digestSubject(1)).toBe("1 thing from AIMS today");
    expect(digestSubject(4)).toBe("4 things from AIMS today");
  });
});
