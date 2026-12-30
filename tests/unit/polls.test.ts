import { describe, expect, it } from "vitest";
import { audienceLabel, simpleAudienceSchema } from "@/features/polls/audience";
import {
  canSeeResults,
  hiddenResultsReason,
  isPollClosed,
  pollResults,
  type ResultsAccess,
} from "@/features/polls/logic";
import { castVoteSchema, createPollSchema } from "@/features/polls/schema";

const NOW = new Date("2026-12-30T06:30:00Z");

describe("isPollClosed", () => {
  it("is closed when its status says so, or once closesAt has passed", () => {
    expect(isPollClosed({ status: "closed", closesAt: null }, NOW)).toBe(true);
    expect(isPollClosed({ status: "open", closesAt: null }, NOW)).toBe(false);
    expect(isPollClosed({ status: "open", closesAt: new Date(NOW.getTime() + 1) }, NOW)).toBe(false);
    expect(isPollClosed({ status: "open", closesAt: NOW }, NOW)).toBe(true);
    expect(isPollClosed({ status: "open", closesAt: new Date(NOW.getTime() - 60_000) }, NOW)).toBe(true);
  });
});

describe("results gating (docs/03 §5.5)", () => {
  const base: ResultsAccess = {
    closed: false,
    visibility: "after_vote",
    hasVoted: false,
    isCreator: false,
    liveAccess: false,
  };

  it.each<[string, Partial<ResultsAccess>, boolean]>([
    ["after_vote, not voted", {}, false],
    ["after_vote, voted", { hasVoted: true }, true],
    ["after_close, voted, still open", { visibility: "after_close", hasVoted: true }, false],
    ["after_close, closed", { visibility: "after_close", closed: true }, true],
    ["always, not voted", { visibility: "always" }, true],
    ["closed after_vote, never voted", { closed: true }, true],
    ["the creator, after_close, open", { visibility: "after_close", isCreator: true }, true],
    ["live-results holder, after_close, open", { visibility: "after_close", liveAccess: true }, true],
  ])("%s → %s", (_label, over, expected) => {
    expect(canSeeResults({ ...base, ...over })).toBe(expected);
  });

  it("explains why counts are hidden", () => {
    expect(hiddenResultsReason(base)).toBe("vote_first");
    expect(hiddenResultsReason({ ...base, visibility: "after_close", hasVoted: true })).toBe("after_close");
    expect(hiddenResultsReason({ ...base, hasVoted: true })).toBeNull();
  });
});

describe("pollResults", () => {
  const options = [{ id: "a" }, { id: "b" }, { id: "c" }];

  it("rounds percentages and marks every option tied at the top as leading", () => {
    const r = pollResults(
      options,
      new Map([
        ["a", 2],
        ["b", 2],
        ["c", 1],
      ]),
    );
    expect(r.total).toBe(5);
    expect(r.options).toEqual([
      { id: "a", count: 2, percent: 40 },
      { id: "b", count: 2, percent: 40 },
      { id: "c", count: 1, percent: 20 },
    ]);
    expect(r.leadingIds).toEqual(["a", "b"]);
  });

  it("has no leader and 0% everywhere before anyone votes", () => {
    const r = pollResults(options, new Map());
    expect(r.total).toBe(0);
    expect(r.options.every((o) => o.percent === 0 && o.count === 0)).toBe(true);
    expect(r.leadingIds).toEqual([]);
  });

  it("uses round(count/total×100), so thirds show as 33/33/33", () => {
    const r = pollResults(
      options,
      new Map([
        ["a", 1],
        ["b", 1],
        ["c", 1],
      ]),
    );
    expect(r.options.map((o) => o.percent)).toEqual([33, 33, 33]);
  });
});

describe("poll form validation copy", () => {
  const parse = (options: string[]) => createPollSchema.safeParse({ question: "Workshop day?", options });
  const messages = (r: ReturnType<typeof parse>) => (r.success ? [] : r.error.issues.map((i) => i.message));

  it("needs at least two real options", () => {
    expect(messages(parse(["Saturday", "   "]))).toEqual(["Add at least two options."]);
  });

  it("treats options as duplicates regardless of case and spacing", () => {
    expect(messages(parse(["Pizza", "pizza "]))).toEqual(["Each option needs to be different."]);
    expect(messages(parse(["Late  night", "late night"]))).toEqual(["Each option needs to be different."]);
  });

  it("trims options and drops empty ones", () => {
    const r = parse([" Saturday ", "", "Sunday"]);
    expect(r.success && r.data.options).toEqual(["Saturday", "Sunday"]);
  });

  it("reads a closing time as IST and defaults to after_vote for everyone", () => {
    const r = createPollSchema.safeParse({
      question: "Q",
      options: ["A", "B"],
      closesAt: "2027-01-05T18:30",
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.closesAt?.toISOString()).toBe("2027-01-05T13:00:00.000Z");
      expect(r.data.resultsVisibility).toBe("after_vote");
      expect(r.data.audience).toEqual({ kind: "all" });
    }
  });

  it("asks for an option when the vote has none", () => {
    const r = castVoteSchema.safeParse({ pollId: "00000000-0000-4000-8000-000000000000", optionId: "" });
    expect(r.success ? [] : r.error.issues.map((i) => i.message)).toEqual(["Pick one of the options."]);
  });
});

describe("audiences", () => {
  it("labels audiences the way people say them", () => {
    expect(audienceLabel({ kind: "all" })).toBe("Everyone");
    expect(audienceLabel({ kind: "tiers", tiers: ["honorable", "council"] })).toBe("Council & Honorable");
    expect(audienceLabel({ kind: "tiers", tiers: ["member", "core", "council"] })).toBe(
      "1st year, Co-head & Council",
    );
    expect(audienceLabel({ kind: "years", years: [2, 1] })).toBe("1st & 2nd years");
    expect(audienceLabel({ kind: "years", years: [3] })).toBe("3rd year");
  });

  it("needs at least one group or year when narrowing", () => {
    const tiers = simpleAudienceSchema.safeParse({ kind: "tiers", tiers: [] });
    expect(tiers.success ? [] : tiers.error.issues.map((i) => i.message)).toEqual([
      "Pick at least one group.",
    ]);
    const years = simpleAudienceSchema.safeParse({ kind: "years", years: [] });
    expect(years.success ? [] : years.error.issues.map((i) => i.message)).toEqual([
      "Pick at least one year.",
    ]);
  });
});
