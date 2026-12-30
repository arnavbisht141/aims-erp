import { slugify } from "@/lib/format";

/**
 * Pure project/collab rules shared by the DAL, actions and UI (unit-tested in tests/unit/projects-logic.test.ts).
 * Nothing here touches the database or the session.
 */

export const PROJECT_STATUSES = [
  "proposed",
  "rejected",
  "active",
  "paused",
  "completed",
  "archived",
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const PROJECT_KINDS = ["independent", "assigned", "research"] as const;
export type ProjectKind = (typeof PROJECT_KINDS)[number];

export const PROJECT_KIND_LABELS: Record<ProjectKind, string> = {
  independent: "Independent",
  assigned: "Assigned",
  research: "Research",
};

export const PROJECT_KIND_HINTS: Record<ProjectKind, string> = {
  independent: "Your own idea, your own team",
  assigned: "Given by the council, with a team",
  research: "A paper, a study, an experiment",
};

export type TeamRole = "lead" | "member" | "mentor";

/** List tabs on /projects. Showcase has its own page (/projects/showcase) but shares the tab bar. */
export const PROJECT_TABS = ["active", "roles", "showcase", "yours", "proposals"] as const;
export type ProjectTab = (typeof PROJECT_TABS)[number];

/** Lead and team ids, the shape the project policies take (src/server/authz/policies.ts). */
export function teamView(team: readonly { id: string; role: TeamRole }[]): {
  leadIds: string[];
  teamIds: string[];
} {
  return { leadIds: team.filter((m) => m.role === "lead").map((m) => m.id), teamIds: team.map((m) => m.id) };
}

/** A project has 1–2 leads (docs/modules/03 §1). */
export const MAX_LEADS = 2;

/** "Last updated 3 weeks ago" shows on active projects quiet for this long [Proposed]. */
export const STALE_AFTER_DAYS = 21;

/** Collab posts auto-expire after 30 days unless renewed [Proposed]. */
export const COLLAB_TTL_DAYS = 30;

const DAY = 86_400_000;

/** Paths under /projects that a slug must never shadow. */
const RESERVED_SLUGS = new Set(["new", "showcase", "edit", "import", "proposals"]);

/** URL-safe base slug from a title, never one of the reserved route names. */
export function projectSlugBase(title: string): string {
  const base = slugify(title) || "project";
  return RESERVED_SLUGS.has(base) ? `${base}-project` : base;
}

/** First free slug: `base`, then `base-2`, `base-3`… */
export function nextFreeSlug(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) {
    const candidate = `${base}-${i}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/**
 * Status moves a lead (or project.manage_any) can make by hand. Proposal decisions and completion
 * have their own actions because they carry extra data (reason, showcase fields).
 */
const MANUAL_TRANSITIONS: Record<ProjectStatus, readonly ProjectStatus[]> = {
  proposed: [],
  rejected: [],
  active: ["paused", "archived"],
  paused: ["active", "archived"],
  completed: [],
  archived: ["active"],
};

export function canTransition(from: ProjectStatus, to: ProjectStatus): boolean {
  return MANUAL_TRANSITIONS[from].includes(to);
}

/** Case-insensitive overlap between two skill lists, keeping the first list's spelling. */
export function skillOverlap(wanted: readonly string[], have: readonly string[]): string[] {
  const haveSet = new Set(have.map((s) => s.trim().toLowerCase()));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of wanted) {
    const k = s.trim().toLowerCase();
    if (!k || seen.has(k) || !haveSet.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out;
}

export function isStale(lastActivityAt: Date, now: Date, status: ProjectStatus): boolean {
  return status === "active" && now.getTime() - lastActivityAt.getTime() > STALE_AFTER_DAYS * DAY;
}

/** "3 weeks ago" style wording for the gentle stale hint. */
export function quietFor(lastActivityAt: Date, now: Date): string {
  const days = Math.max(0, Math.floor((now.getTime() - lastActivityAt.getTime()) / DAY));
  if (days < 14) return `${days} days`;
  if (days < 60) return `${Math.floor(days / 7)} weeks`;
  return `${Math.floor(days / 30)} months`;
}

/** Expiry is computed, not flipped by a job: a post is open while status is open and it hasn't expired. */
export function isCollabOpen(post: { status: string; expiresAt: Date }, now: Date): boolean {
  return post.status === "open" && post.expiresAt.getTime() > now.getTime();
}

export function collabExpiry(now: Date): Date {
  return new Date(now.getTime() + COLLAB_TTL_DAYS * DAY);
}

export const COLLAB_KINDS = [
  "teammates_for_project",
  "research_partner",
  "hackathon_team",
  "study_buddy",
  "other",
] as const;
export type CollabKind = (typeof COLLAB_KINDS)[number];

export const COLLAB_TABS = ["open", "yours", "interested"] as const;
export type CollabTab = (typeof COLLAB_TABS)[number];

export const COLLAB_KIND_LABELS: Record<CollabKind, string> = {
  teammates_for_project: "Project teammates",
  research_partner: "Research partner",
  hackathon_team: "Hackathon team",
  study_buddy: "Study buddy",
  other: "Something else",
};

export const PROJECT_LINK_KINDS = ["repo", "demo", "paper", "design", "docs", "other"] as const;
export type ProjectLinkKind = (typeof PROJECT_LINK_KINDS)[number];

export const PROJECT_LINK_LABELS: Record<ProjectLinkKind, string> = {
  repo: "Repo",
  demo: "Demo",
  paper: "Paper",
  design: "Design",
  docs: "Docs",
  other: "Link",
};

/** Best guess at a link's kind from its URL (used by the import and as a form default). */
export function guessLinkKind(url: string): ProjectLinkKind {
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return "other";
  }
  if (/(^|\.)(github\.com|gitlab\.com|bitbucket\.org|huggingface\.co)$/.test(host)) return "repo";
  if (/(^|\.)(arxiv\.org|doi\.org|openreview\.net|aclanthology\.org|semanticscholar\.org)$/.test(host))
    return "paper";
  if (/(^|\.)(figma\.com|canva\.com|behance\.net|dribbble\.com)$/.test(host)) return "design";
  if (/(^|\.)(notion\.site|notion\.so|readthedocs\.io|gitbook\.io)$/.test(host) || host.startsWith("docs."))
    return "docs";
  if (
    /(^|\.)(vercel\.app|netlify\.app|streamlit\.app|pages\.dev|github\.io|onrender\.com|hf\.space)$/.test(
      host,
    )
  )
    return "demo";
  return "other";
}
