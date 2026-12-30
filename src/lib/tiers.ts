/** Tier names (docs/02-glossary.md). Pure module, safe for client and server. */
export const TIERS = ["member", "core", "council", "honorable"] as const;
export type Tier = (typeof TIERS)[number];

/** UI labels: say "1st year" for tier `member` so it doesn't clash with "member" the person. */
export const TIER_LABELS: Record<Tier, string> = {
  member: "1st year",
  core: "Co-head",
  council: "Council",
  honorable: "Honorable",
};

export function yearLabel(yearOfStudy: number | null): string {
  if (yearOfStudy === null) return "Alumni";
  if (yearOfStudy <= 1) return "1st year";
  if (yearOfStudy === 2) return "2nd year";
  if (yearOfStudy === 3) return "3rd year";
  if (yearOfStudy === 4) return "4th year";
  return "Alumni";
}
