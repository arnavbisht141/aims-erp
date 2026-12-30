import { describe, expect, it } from "vitest";
import { jaroWinkler } from "@/server/services/attendance/jaro-winkler";
import { buildRoster, matchRow, type RosterMember } from "@/server/services/attendance/match";
import { normaliseName, normaliseRoll } from "@/server/services/attendance/normalise";

const m = (id: string, name: string, extra: Partial<RosterMember> = {}): RosterMember => ({
  id,
  name,
  rollNo: null,
  emails: [],
  aliases: [],
  inAudience: true,
  ...extra,
});

const roster = buildRoster([
  m("arjun", "Arjun Nair", { emails: ["arjun.nair@example.com"], rollNo: "2K26/CO/101" }),
  m("arnav", "Arnav Bisht", { aliases: ["arnav b"] }),
  m("ananya", "Ananya Iyer"),
  m("rohan-d", "Rohan Das"),
  m("rohan-s", "Rohan Sharma"),
  m("priya-1", "Priya Nambiar", { inAudience: false }),
  m("priya-2", "Priya Nambiar"),
  m("zoya", "Zoë Siddiqui"),
  m("kabir", "Kabir Sethi", { inAudience: false }),
]);

const row = (r: { name?: string; email?: string; rollNo?: string }) => ({
  name: r.name ?? null,
  email: r.email ?? null,
  rollNo: r.rollNo ?? null,
});

describe("normalisation", () => {
  it("lowercases, strips diacritics and punctuation", () => {
    expect(normaliseName("  Zoë   SIDDIQUI. ")).toBe("zoe siddiqui");
    expect(normaliseRoll("2k22 / co / 101")).toBe(normaliseRoll("2K22CO101"));
  });

  it("jaro-winkler behaves", () => {
    expect(jaroWinkler("martha", "martha")).toBe(1);
    expect(jaroWinkler("martha", "marhta")).toBeCloseTo(0.961, 2);
    expect(jaroWinkler("abc", "")).toBe(0);
  });
});

describe("matcher order (docs/modules/02 §3.2)", () => {
  it("email, then roll number, then alias, then exact name", () => {
    expect(
      matchRow(row({ email: "ARJUN.NAIR@example.com", name: "Someone Else" }), roster).match,
    ).toMatchObject({ memberId: "arjun", method: "email" });
    expect(matchRow(row({ rollNo: "2k26co101" }), roster).match).toMatchObject({
      memberId: "arjun",
      method: "roll",
    });
    expect(matchRow(row({ name: "Arnav B." }), roster).match).toMatchObject({
      memberId: "arnav",
      method: "alias",
    });
    expect(matchRow(row({ name: "zoe siddiqui" }), roster).match).toMatchObject({
      memberId: "zoya",
      method: "name",
    });
    expect(matchRow(row({ name: "Nair Arjun" }), roster).match).toMatchObject({
      memberId: "arjun",
      method: "name",
    });
  });

  it("an unknown email falls through to the name", () => {
    expect(matchRow(row({ email: "arjun2004@gmail.com", name: "Arjun Nair" }), roster).match).toMatchObject({
      memberId: "arjun",
      method: "name",
    });
    // No name at all: the email's local part is a hint, matched only fuzzily (so it's flagged in review).
    expect(matchRow(row({ email: "ananya.iyer2005@gmail.com" }), roster).match).toMatchObject({
      memberId: "ananya",
      method: "fuzzy",
    });
  });

  it("auto-matches a clear typo but flags it as fuzzy", () => {
    const res = matchRow(row({ name: "Ananya Iyre" }), roster);
    expect(res.match).toMatchObject({ memberId: "ananya", method: "fuzzy" });
    expect(res.match!.score).toBeGreaterThanOrEqual(0.85);
  });

  it("matches extra middle names by word containment", () => {
    expect(matchRow(row({ name: "Arjun Kumar Nair" }), roster).match).toMatchObject({
      memberId: "arjun",
      method: "fuzzy",
    });
  });

  it("asks a human when two people are close (top-3 candidates)", () => {
    const res = matchRow(row({ name: "Rohan" }), roster);
    expect(res.match).toBeNull();
    expect(res.candidates.map((c) => c.memberId).sort()).toEqual(["rohan-d", "rohan-s"]);
  });

  it("breaks a shared exact name with the expected audience, else asks", () => {
    expect(matchRow(row({ name: "Priya Nambiar" }), roster).match).toMatchObject({
      memberId: "priya-2",
      method: "name",
    });
    const both = buildRoster([m("a", "Priya Nambiar"), m("b", "Priya Nambiar")]);
    const res = matchRow(row({ name: "Priya Nambiar" }), both);
    expect(res.match).toBeNull();
    expect(res.candidates).toHaveLength(2);
  });

  it("matches people outside the audience too (they become extras)", () => {
    expect(matchRow(row({ name: "Kabir Sethi" }), roster).match).toMatchObject({ memberId: "kabir" });
  });

  it("returns nothing for strangers", () => {
    const res = matchRow(row({ name: "Random Guest" }), roster);
    expect(res.match).toBeNull();
    expect(res.candidates.every((c) => c.score >= 0.7)).toBe(true);
  });
});
