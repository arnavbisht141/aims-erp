import { describe, expect, it } from "vitest";
import { applicationLabel, yearsLine } from "@/features/opportunities/meta";
import {
  canonicalLink,
  createOpportunitySchema,
  deadlineFromDate,
  linkVariants,
} from "@/lib/schemas/opportunities";

describe("canonicalLink", () => {
  it("drops fragments, tracking params and trailing slashes", () => {
    expect(canonicalLink("https://Example.com/jobs/?utm_source=wa&utm_medium=x#apply")).toBe(
      "https://example.com/jobs",
    );
    expect(canonicalLink("https://example.com/")).toBe("https://example.com");
    expect(canonicalLink("https://example.com/apply?id=7&fbclid=abc")).toBe("https://example.com/apply?id=7");
  });

  it("keeps meaningful query strings and path case", () => {
    expect(canonicalLink("https://forms.gle/AbCdEf?usp=sf")).toBe("https://forms.gle/AbCdEf?usp=sf");
  });

  it("returns unparseable input trimmed rather than throwing", () => {
    expect(canonicalLink("  not a url ")).toBe("not a url");
  });
});

describe("linkVariants (duplicate check)", () => {
  it("covers www and trailing-slash spellings of the same page", () => {
    const v = linkVariants("https://www.example.com/jobs/?utm_campaign=x");
    expect(v).toEqual(
      expect.arrayContaining([
        "https://www.example.com/jobs",
        "https://example.com/jobs",
        "https://example.com/jobs/",
      ]),
    );
  });
});

describe("deadlineFromDate", () => {
  it("is the end of that day in IST", () => {
    expect(deadlineFromDate("2027-02-14").toISOString()).toBe("2027-02-14T18:29:59.000Z");
  });
});

describe("opportunity form schema", () => {
  const base = {
    link: "https://example.com/role",
    title: "ML intern",
    organisation: "Example",
    type: "internship",
  };

  it("uses the carried-over friendly copy", () => {
    const res = createOpportunitySchema.safeParse({ ...base, link: "example.com", title: " ", type: "" });
    expect(res.success).toBe(false);
    if (!res.success) {
      const msgs = res.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
      expect(msgs).toContain("link: Enter a full web address starting with https://");
      expect(msgs).toContain("title: Enter a title.");
      expect(msgs).toContain("type: Choose a type.");
    }
  });

  it("dedupes and sorts eligible years, defaults to remote and no tags", () => {
    const res = createOpportunitySchema.parse({ ...base, eligibleYears: [3, 2, 3] });
    expect(res.eligibleYears).toEqual([2, 3]);
    expect(res.locationKind).toBe("remote");
    expect(res.tags).toEqual([]);
    expect(res.deadline).toBeNull();
  });
});

describe("display helpers", () => {
  it("describes eligible years in plain words", () => {
    expect(yearsLine([])).toBe("Everyone");
    expect(yearsLine([2])).toBe("2nd years");
    expect(yearsLine([3, 2])).toBe("2nd and 3rd years");
    expect(yearsLine([1, 2, 3])).toBe("1st–3rd years");
    expect(yearsLine([1, 3, 4])).toBe("1st, 3rd and 4th years");
  });

  it("reads 'selected' as a win for hackathons and competitions", () => {
    expect(applicationLabel("selected", "hackathon")).toBe("Won or placed");
    expect(applicationLabel("selected", "internship")).toBe("Selected");
    expect(applicationLabel("rejected", "job")).toBe("Not selected");
  });
});
