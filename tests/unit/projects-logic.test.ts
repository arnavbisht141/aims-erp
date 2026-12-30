import { describe, expect, it } from "vitest";
import { parseCsv, parseProjectImport } from "@/features/projects/import-parse";
import {
  canTransition,
  collabExpiry,
  guessLinkKind,
  isCollabOpen,
  isStale,
  nextFreeSlug,
  projectSlugBase,
  quietFor,
  skillOverlap,
  teamView,
} from "@/features/projects/logic";

const NOW = new Date("2026-12-30T06:30:00Z");
const DAY = 86_400_000;

describe("project slugs", () => {
  it("slugifies titles and never shadows a /projects route", () => {
    expect(projectSlugBase("Mess Menu RAG Bot!")).toBe("mess-menu-rag-bot");
    expect(projectSlugBase("New")).toBe("new-project");
    expect(projectSlugBase("Showcase")).toBe("showcase-project");
    expect(projectSlugBase("🚀🚀")).toBe("project");
  });

  it("picks the first free suffix", () => {
    expect(nextFreeSlug("drone", new Set())).toBe("drone");
    expect(nextFreeSlug("drone", new Set(["drone", "drone-2"]))).toBe("drone-3");
  });
});

describe("status transitions (lifecycle, docs/modules/03 §1)", () => {
  it("allows pause/resume/archive by hand, not proposal or completion shortcuts", () => {
    expect(canTransition("active", "paused")).toBe(true);
    expect(canTransition("paused", "active")).toBe(true);
    expect(canTransition("active", "archived")).toBe(true);
    expect(canTransition("archived", "active")).toBe(true);
    expect(canTransition("proposed", "active")).toBe(false);
    expect(canTransition("rejected", "active")).toBe(false);
    expect(canTransition("active", "completed")).toBe(false);
    expect(canTransition("completed", "archived")).toBe(false);
  });
});

describe("matching and freshness", () => {
  it("overlaps skills case-insensitively, keeping the wanted spelling", () => {
    expect(skillOverlap(["PyTorch", "React", "react"], ["pytorch", "SQL", "REACT"])).toEqual([
      "PyTorch",
      "React",
    ]);
    expect(skillOverlap(["Go"], [])).toEqual([]);
  });

  it("flags only active projects quiet for more than three weeks", () => {
    expect(isStale(new Date(NOW.getTime() - 22 * DAY), NOW, "active")).toBe(true);
    expect(isStale(new Date(NOW.getTime() - 20 * DAY), NOW, "active")).toBe(false);
    expect(isStale(new Date(NOW.getTime() - 90 * DAY), NOW, "completed")).toBe(false);
    expect(quietFor(new Date(NOW.getTime() - 22 * DAY), NOW)).toBe("3 weeks");
    expect(quietFor(new Date(NOW.getTime() - 70 * DAY), NOW)).toBe("2 months");
  });

  it("treats collab expiry as computed, 30 days out", () => {
    const expiresAt = collabExpiry(NOW);
    expect(expiresAt.getTime() - NOW.getTime()).toBe(30 * DAY);
    expect(isCollabOpen({ status: "open", expiresAt }, NOW)).toBe(true);
    expect(isCollabOpen({ status: "open", expiresAt: new Date(NOW.getTime() - 1) }, NOW)).toBe(false);
    expect(isCollabOpen({ status: "closed", expiresAt }, NOW)).toBe(false);
  });

  it("builds the lead/team view the policies take", () => {
    expect(
      teamView([
        { id: "a", role: "lead" },
        { id: "b", role: "member" },
        { id: "c", role: "mentor" },
      ]),
    ).toEqual({ leadIds: ["a"], teamIds: ["a", "b", "c"] });
  });

  it("guesses link kinds from hosts", () => {
    expect(guessLinkKind("https://github.com/aims/bot")).toBe("repo");
    expect(guessLinkKind("https://arxiv.org/abs/2401.00001")).toBe("paper");
    expect(guessLinkKind("https://www.figma.com/file/x")).toBe("design");
    expect(guessLinkKind("https://bot.vercel.app")).toBe("demo");
    expect(guessLinkKind("https://docs.example.com")).toBe("docs");
    expect(guessLinkKind("not a url")).toBe("other");
  });
});

describe("project import CSV (D-033)", () => {
  it("parses quotes, escaped quotes, commas and newlines inside fields", () => {
    expect(parseCsv('a,b\n"x, y","say ""hi"""\r\n"multi\nline",z\n')).toEqual([
      ["a", "b"],
      ["x, y", 'say "hi"'],
      ["multi\nline", "z"],
    ]);
  });

  it("reads rows: leads, member roles, mentors, link kinds", () => {
    const { rows, headerError } = parseProjectImport(
      [
        "Title,Kind,Status,Lead_Emails,Member_Emails,Links,Tags",
        'Drone Swarm,research,active,A@Example.com,"b@example.com:Frontend; c@example.com:mentor; d@example.com:lead","repo=https://github.com/x/y; https://swarm.vercel.app","ROS; CV"',
      ].join("\n"),
    );
    expect(headerError).toBeNull();
    expect(rows).toHaveLength(1);
    const r = rows[0]!;
    expect(r.errors).toEqual([]);
    expect(r.kind).toBe("research");
    expect(r.leadEmails).toEqual(["a@example.com", "d@example.com"]);
    expect(r.members).toEqual([
      { email: "b@example.com", role: "member", roleTitle: "Frontend" },
      { email: "c@example.com", role: "mentor", roleTitle: null },
    ]);
    expect(r.links).toEqual([
      { kind: "repo", url: "https://github.com/x/y" },
      { kind: "demo", url: "https://swarm.vercel.app" },
    ]);
    expect(r.tags).toEqual(["ROS", "CV"]);
  });

  it("reports problems per row with line numbers", () => {
    const { rows } = parseProjectImport(
      [
        "title,kind,status,lead_emails,member_emails,links",
        ",weird,done,,x@y.com:member,github.com/nope",
        "Ok,,,a@x.com;b@x.com;c@x.com,a@x.com,",
      ].join("\n"),
    );
    expect(rows[0]!.line).toBe(2);
    expect(rows[0]!.errors).toEqual(
      expect.arrayContaining([
        "Missing title.",
        expect.stringContaining("Unknown kind"),
        expect.stringContaining("Unknown status"),
        "Needs at least one lead email.",
        expect.stringContaining("isn't a full web address"),
      ]),
    );
    expect(rows[1]!.errors).toEqual(
      expect.arrayContaining(["At most 2 leads.", "a@x.com is listed as a lead and a member."]),
    );
  });

  it("requires title and lead_emails columns", () => {
    expect(parseProjectImport("name\nx").headerError).toMatch(/lead_emails/);
    expect(parseProjectImport("foo,bar\n1,2").headerError).toMatch(/title/);
    expect(parseProjectImport("").headerError).toMatch(/empty/);
  });
});
