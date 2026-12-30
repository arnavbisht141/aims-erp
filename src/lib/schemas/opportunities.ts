import { z } from "zod";
import { chipList, optionalDateString, optionalText, requiredText, urlField } from "@/lib/validation";

/** Opportunities (docs/modules/04). Pure module: shared by forms (client) and actions (server). */
export const OPPORTUNITY_TYPES = [
  "internship",
  "hackathon",
  "research",
  "fellowship",
  "competition",
  "job",
  "scholarship",
  "event",
  "other",
] as const;
export type OpportunityType = (typeof OPPORTUNITY_TYPES)[number];

export const OPPORTUNITY_TYPE_LABELS: Record<OpportunityType, string> = {
  internship: "Internship",
  hackathon: "Hackathon",
  research: "Research",
  fellowship: "Fellowship",
  competition: "Competition",
  job: "Job",
  scholarship: "Scholarship",
  event: "Event",
  other: "Other",
};

/** Types where "Find teammates" makes sense (module 04: "Looking for team (hackathons)"). */
export const TEAM_TYPES: readonly OpportunityType[] = ["hackathon", "competition"];

export const LOCATION_KINDS = ["remote", "onsite", "hybrid"] as const;
export type LocationKind = (typeof LOCATION_KINDS)[number];
export const LOCATION_LABELS: Record<LocationKind, string> = {
  remote: "Remote",
  onsite: "On-site",
  hybrid: "Hybrid",
};

export const APPLICATION_STATUSES = ["applied", "shortlisted", "selected", "rejected", "withdrawn"] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];
export const APPLICATION_LABELS: Record<ApplicationStatus, string> = {
  applied: "Applied",
  shortlisted: "Shortlisted",
  selected: "Selected",
  rejected: "Not selected",
  withdrawn: "Withdrawn",
};

export const REPORT_REASONS = ["spam", "expired", "broken_link", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_LABELS: Record<ReportReason, string> = {
  spam: "Spam or a scam",
  expired: "Already closed",
  broken_link: "The link is broken",
  other: "Something else",
};

/** Years a post can be limited to. Empty = open to everyone. */
export const ELIGIBLE_YEARS = [1, 2, 3, 4] as const;

/** Duplicate-link window (module 04: "warn if the same link was posted in the last 60 days"). */
export const DUPLICATE_WINDOW_DAYS = 60;

export const opportunityFields = z.object({
  link: urlField(),
  title: requiredText("Enter a title.", 140),
  organisation: requiredText("Enter the organisation or host.", 100),
  type: z.enum(OPPORTUNITY_TYPES, { error: "Choose a type." }),
  /** IST calendar date (YYYY-MM-DD); stored as the end of that day. Empty = rolling. */
  deadline: optionalDateString,
  locationKind: z.enum(LOCATION_KINDS, { error: "Choose remote, on-site or hybrid." }).default("remote"),
  locationText: optionalText(100),
  eligibilityText: optionalText(300),
  eligibleYears: z
    .array(z.number().int().min(1).max(4))
    .max(4)
    .default([])
    .transform((ys) => [...new Set(ys)].sort((a, b) => a - b)),
  stipendText: optionalText(100),
  descriptionMd: z.string().trim().max(5000, "Keep it under 5000 characters.").default(""),
  tags: chipList(8),
});

export const createOpportunitySchema = opportunityFields;
export const updateOpportunitySchema = opportunityFields.extend({ id: z.uuid() });
export type OpportunityInput = z.input<typeof opportunityFields>;

export const checkLinkSchema = z.object({ link: urlField() });

export const hideOpportunitySchema = z.object({
  id: z.uuid(),
  hidden: z.boolean(),
  reason: optionalText(300),
});

export const reportOpportunitySchema = z.object({
  id: z.uuid(),
  reason: z.enum(REPORT_REASONS, { error: "Pick a reason." }),
});

export const saveOpportunitySchema = z.object({ id: z.uuid(), saved: z.boolean() });

/** `status: null` stops tracking (deletes your application row). */
export const applicationStatusSchema = z.object({
  opportunityId: z.uuid(),
  status: z.enum(APPLICATION_STATUSES).nullable(),
});

export const shareWinSchema = z.object({ opportunityId: z.uuid() });

/** End of the given IST calendar day as a UTC instant. IST has no DST, so the offset is fixed. */
export function deadlineFromDate(date: string): Date {
  return new Date(`${date}T23:59:59+05:30`);
}

/**
 * The form of a link we store and compare: no fragment, no tracking params, no trailing slash on
 * a path. Host case is normalised by the URL parser. Returns the input unchanged if it won't parse.
 */
export function canonicalLink(raw: string): string {
  try {
    const u = new URL(raw.trim());
    u.hash = "";
    for (const key of [...u.searchParams.keys()]) {
      if (/^(utm_|fbclid$|gclid$|ref$|ref_src$|mc_)/i.test(key)) u.searchParams.delete(key);
    }
    let s = u.toString();
    if (u.pathname !== "/" && s.endsWith("/") && !u.search) s = s.slice(0, -1);
    if (u.pathname === "/" && !u.search) s = s.replace(/\/$/, "");
    return s;
  } catch {
    return raw.trim();
  }
}

/** Spellings of the same link that should count as a duplicate (with/without www, trailing slash). */
export function linkVariants(raw: string): string[] {
  const base = canonicalLink(raw);
  const out = new Set<string>([base, raw.trim()]);
  try {
    const u = new URL(base);
    const alt = new URL(base);
    alt.hostname = u.hostname.startsWith("www.") ? u.hostname.slice(4) : `www.${u.hostname}`;
    for (const s of [u.toString(), alt.toString()]) {
      const trimmed = s.endsWith("/") ? s.slice(0, -1) : s;
      out.add(trimmed);
      out.add(`${trimmed}/`);
    }
  } catch {
    // unparseable: compare as typed
  }
  return [...out];
}
