import { z } from "zod";
import { parseIstLocal } from "@/lib/dates";
import { optionalText, requiredText } from "@/lib/validation";
import { simpleAudienceSchema } from "./audience";

/** Client-safe poll schemas and copy (docs/modules/07; messages carried over from the prototype). */
export const RESULTS_VISIBILITY = ["always", "after_vote", "after_close"] as const;
export type ResultsVisibility = (typeof RESULTS_VISIBILITY)[number];

export const RESULTS_VISIBILITY_LABELS: Record<ResultsVisibility, { label: string; hint: string }> = {
  after_vote: { label: "After they vote", hint: "Nobody's swayed by the crowd before voting." },
  after_close: { label: "When it closes", hint: "Results stay hidden until you close the poll." },
  always: { label: "Always", hint: "Everyone sees live counts, even before voting." },
};

export const MAX_POLL_OPTIONS = 10;

const optionsField = z
  .array(z.string().max(120, "Keep each option under 120 characters."))
  .max(MAX_POLL_OPTIONS, `${MAX_POLL_OPTIONS} options is plenty.`)
  .transform((list) => list.map((s) => s.trim().replace(/\s+/g, " ")).filter(Boolean))
  .refine((list) => list.length >= 2, "Add at least two options.")
  .refine(
    (list) => new Set(list.map((s) => s.toLowerCase())).size === list.length,
    "Each option needs to be different.",
  );

/** A `datetime-local` value in IST, or empty for "no deadline". */
const closesAtField = z
  .string()
  .optional()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v), "Pick a date and time.")
  .transform((v) => (v ? parseIstLocal(v) : null));

export const createPollSchema = z.object({
  question: requiredText("Enter the question people will answer.", 200),
  description: optionalText(2000),
  options: optionsField,
  resultsVisibility: z.enum(RESULTS_VISIBILITY).default("after_vote"),
  audience: simpleAudienceSchema.default({ kind: "all" }),
  closesAt: closesAtField,
});

export const castVoteSchema = z.object({ pollId: z.uuid(), optionId: z.uuid("Pick one of the options.") });

export const closePollSchema = z.object({
  pollId: z.uuid(),
  outcome: optionalText(1000),
});

export const deletePollSchema = z.object({ pollId: z.uuid() });
