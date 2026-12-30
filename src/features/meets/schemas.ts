import { z } from "zod";
import { audienceSchema } from "@/lib/audience";
import { parseIstLocal } from "@/lib/dates";
import { optionalText, optionalUrl, requiredText, urlField } from "@/lib/validation";

/**
 * Validation for meets and attendance, shared by the forms (client) and the actions (server), so
 * the friendly copy lives in one place. Pure: no server imports.
 */

const MEET_MODES = ["online", "offline", "hybrid"] as const;

const istLocal = (message: string) =>
  z
    .string()
    .trim()
    .refine((v) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v), message)
    .transform((v) => parseIstLocal(v));

export const meetFormSchema = z
  .object({
    meetId: z.uuid().optional(),
    title: requiredText("Give the meet a title.", 120),
    description: optionalText(4000),
    type: z.string().trim().min(1, "Pick a meet type."),
    mode: z.enum(MEET_MODES, "Pick online, offline or hybrid."),
    startsAt: istLocal("Pick a start date and time."),
    endsAt: istLocal("Pick an end time."),
    location: optionalText(200),
    meetLink: optionalUrl("Paste the full Meet link, starting with https://"),
    audience: audienceSchema,
    customMemberIds: z.array(z.uuid()).max(500).default([]),
    countsTowardStats: z.boolean().default(true),
    presentThresholdMinutes: z.number().int().min(0, "Can't be negative.").max(600).nullable().default(null),
    notify: z.boolean().default(true),
  })
  .superRefine((v, ctx) => {
    if (v.endsAt.getTime() <= v.startsAt.getTime())
      ctx.addIssue({ code: "custom", path: ["endsAt"], message: "It has to end after it starts." });
    if (v.endsAt.getTime() - v.startsAt.getTime() > 3 * 86_400_000)
      ctx.addIssue({
        code: "custom",
        path: ["endsAt"],
        message: "Meets last up to 3 days. Use an event for longer things.",
      });
    if (v.mode !== "online" && !v.location)
      ctx.addIssue({ code: "custom", path: ["location"], message: "Where is it? Add a room or venue." });
    if (v.audience.kind === "custom" && v.customMemberIds.length === 0)
      ctx.addIssue({ code: "custom", path: ["customMemberIds"], message: "Add at least one person." });
  });

export type MeetFormInput = z.input<typeof meetFormSchema>;

export const meetIdSchema = z.object({ meetId: z.uuid() });

export const minutesSchema = z.object({
  meetId: z.uuid(),
  bodyMd: z.string().max(20_000, "Minutes are capped at 20,000 characters."),
});

export const DOC_KINDS = ["slides", "folder", "recording", "minutes", "other"] as const;
export const DOC_KIND_LABELS: Record<(typeof DOC_KINDS)[number], string> = {
  slides: "Slides",
  folder: "Drive folder",
  recording: "Recording",
  minutes: "Minutes doc",
  other: "Link",
};

export const meetDocumentSchema = z.object({
  meetId: z.uuid(),
  title: requiredText("Give the link a name.", 120),
  url: urlField(),
  kind: z.enum(DOC_KINDS).default("other"),
});

export const removeDocumentSchema = z.object({ documentId: z.uuid() });

/* ---------- Attendance ---------- */

export const EXCUSE_CATEGORIES = ["academic", "health", "personal", "clash", "other"] as const;
export const EXCUSE_CATEGORY_LABELS: Record<(typeof EXCUSE_CATEGORIES)[number], string> = {
  academic: "Academic",
  health: "Health",
  personal: "Personal",
  clash: "Clash",
  other: "Other",
};

export const submitExcuseSchema = z.object({
  recordId: z.uuid(),
  reason: requiredText("Tell us what happened, even one line is fine.", 500),
  category: z.enum(EXCUSE_CATEGORIES).nullable().default(null),
});

export const reviewExcuseSchema = z.object({
  recordId: z.uuid(),
  decision: z.enum(["accepted", "rejected"]),
  note: optionalText(300),
});

export const markSchema = z.object({
  meetId: z.uuid(),
  marks: z
    .array(z.object({ memberId: z.uuid(), status: z.enum(["present", "absent", "unmarked"]) }))
    .min(1)
    .max(500),
});

export const MAX_PDF_BYTES = 1_000_000;

export const rowDecisionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("member"), memberId: z.uuid(), remember: z.boolean().default(false) }),
  z.object({ kind: z.literal("ignore") }),
  z.object({ kind: z.literal("reset") }),
]);

export const updateImportRowsSchema = z.object({
  importId: z.uuid(),
  updates: z
    .array(
      z.object({
        key: z.string().max(24),
        decision: rowDecisionSchema.optional(),
        statusOverride: z.enum(["present", "absent"]).nullable().optional(),
      }),
    )
    .min(1)
    .max(500),
});

export const overwriteSchema = z.object({
  importId: z.uuid(),
  memberIds: z.array(z.uuid()).min(1).max(500),
  overwrite: z.boolean(),
});

export const importIdSchema = z.object({ importId: z.uuid() });
