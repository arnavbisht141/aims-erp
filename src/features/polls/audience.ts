import { z } from "zod";
import { TIERS, TIER_LABELS, type Tier } from "@/lib/tiers";

/**
 * The audience a poll or announcement can target: everyone, some tiers, or some years of study
 * (docs/modules/07, 09 §1). Meets have a richer audience (project, custom); these two don't need it.
 * Client-safe, so forms and server actions share one schema and one set of messages.
 */
export const simpleAudienceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("all") }),
  z.object({ kind: z.literal("tiers"), tiers: z.array(z.enum(TIERS)).min(1, "Pick at least one group.") }),
  z.object({
    kind: z.literal("years"),
    years: z.array(z.number().int().min(1).max(4)).min(1, "Pick at least one year."),
  }),
]);

export type SimpleAudience = z.infer<typeof simpleAudienceSchema>;

const YEAR_WORDS: Record<number, string> = { 1: "1st", 2: "2nd", 3: "3rd", 4: "4th" };

function joinWords(words: string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} & ${words[words.length - 1]}`;
}

/** "Everyone", "Council & Honorable", "1st & 2nd years". */
export function audienceLabel(a: {
  kind: string;
  tiers?: readonly Tier[];
  years?: readonly number[];
}): string {
  if (a.kind === "tiers" && a.tiers?.length) {
    const ordered = TIERS.filter((t) => a.tiers?.includes(t));
    return joinWords(ordered.map((t) => TIER_LABELS[t]));
  }
  if (a.kind === "years" && a.years?.length) {
    const ys = [...a.years].sort((x, y) => x - y);
    return `${joinWords(ys.map((y) => YEAR_WORDS[y] ?? `${y}th`))} year${ys.length > 1 ? "s" : ""}`;
  }
  return "Everyone";
}
