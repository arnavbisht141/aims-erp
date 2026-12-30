import { describe, expect, it } from "vitest";
import { academicYearEnd, deriveTier, nextRolloverDate, resolveTier, yearOfStudy } from "@/server/authz/tier";

// 1 Aug 00:00 IST = 31 Jul 18:30 UTC.
const IST = (iso: string) => new Date(iso + "+05:30");

describe("academicYearEnd (Asia/Kolkata)", () => {
  it("is the next calendar year from the rollover onwards", () => {
    expect(academicYearEnd(IST("2026-12-28T12:00:00"))).toBe(2027);
    expect(academicYearEnd(IST("2026-08-01T00:00:00"))).toBe(2027);
  });
  it("is the current year before the rollover", () => {
    expect(academicYearEnd(IST("2026-07-31T23:59:59"))).toBe(2026);
    expect(academicYearEnd(IST("2027-01-15T10:00:00"))).toBe(2027);
  });
  it("uses IST, not UTC, at the boundary", () => {
    // 31 Jul 19:00 UTC is already 1 Aug 00:30 in IST.
    expect(academicYearEnd(new Date("2026-07-31T19:00:00Z"))).toBe(2027);
    expect(academicYearEnd(new Date("2026-07-31T18:00:00Z"))).toBe(2026);
  });
  it("honours a custom rollover date", () => {
    expect(academicYearEnd(IST("2026-07-20T00:00:00"), { month: 7, day: 15 })).toBe(2027);
  });
});

describe("deriveTier", () => {
  const now = IST("2026-12-28T12:00:00"); // E = 2027
  it.each([
    [2027, "honorable"],
    [2028, "council"],
    [2029, "core"],
    [2030, "member"],
    [2031, "member"], // not started yet
    [2025, "honorable"], // alumni
  ] as const)("grad year %i → %s", (grad, tier) => {
    expect(deriveTier(grad, now)).toBe(tier);
  });

  it("moves everyone up at the rollover with no cron", () => {
    expect(deriveTier(2029, IST("2027-07-31T23:59:00"))).toBe("core");
    expect(deriveTier(2029, IST("2027-08-01T00:00:00"))).toBe("council");
  });
});

describe("yearOfStudy", () => {
  const now = IST("2026-12-28T12:00:00");
  it("counts 1–4 and null after graduation", () => {
    expect(yearOfStudy(2030, now)).toBe(1);
    expect(yearOfStudy(2027, now)).toBe(4);
    expect(yearOfStudy(2026, now)).toBeNull();
    expect(yearOfStudy(2032, now)).toBe(1);
  });
});

describe("resolveTier overrides", () => {
  const now = IST("2026-12-28T12:00:00");
  it("uses an override without expiry", () => {
    expect(resolveTier({ gradYear: 2029, tierOverride: "council", tierOverrideUntil: null }, now)).toBe(
      "council",
    );
  });
  it("uses an override until it expires", () => {
    const until = IST("2027-01-01T00:00:00");
    expect(resolveTier({ gradYear: 2029, tierOverride: "council", tierOverrideUntil: until }, now)).toBe(
      "council",
    );
    expect(
      resolveTier(
        { gradYear: 2029, tierOverride: "council", tierOverrideUntil: until },
        IST("2027-01-02T00:00:00"),
      ),
    ).toBe("core");
  });
});

describe("nextRolloverDate", () => {
  it("is midnight IST on the next 1 Aug", () => {
    expect(nextRolloverDate(IST("2026-12-28T12:00:00")).toISOString()).toBe("2027-07-31T18:30:00.000Z");
    expect(nextRolloverDate(IST("2026-07-31T12:00:00")).toISOString()).toBe("2026-07-31T18:30:00.000Z");
  });
});
