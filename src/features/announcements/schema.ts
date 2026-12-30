import { z } from "zod";
import { optionalText, optionalUrl, requiredText } from "@/lib/validation";
import { simpleAudienceSchema } from "@/features/polls/audience";

/** Client-safe announcement schemas (docs/modules/09 §1). */
export const ANNOUNCEMENT_KINDS = ["normal", "win"] as const;
export type AnnouncementKind = (typeof ANNOUNCEMENT_KINDS)[number];

const announcementFields = z.object({
  title: requiredText("Give it a title.", 140),
  bodyMd: z.string().trim().max(5000, "Keep it under 5000 characters.").default(""),
  kind: z.enum(ANNOUNCEMENT_KINDS).default("normal"),
  audience: simpleAudienceSchema.default({ kind: "all" }),
  pinned: z.boolean().default(false),
  important: z.boolean().default(false),
  ctaLabel: optionalText(40),
  ctaUrl: optionalUrl(),
  coverUrl: optionalUrl("Enter a full image address starting with https://"),
});

type CtaShape = { ctaLabel: string | null; ctaUrl: string | null };

function ctaPair(v: CtaShape, ctx: z.RefinementCtx) {
  if (!!v.ctaLabel === !!v.ctaUrl) return;
  ctx.addIssue({
    code: "custom",
    path: [v.ctaLabel ? "ctaUrl" : "ctaLabel"],
    message: "Add both a button label and a link, or leave both empty.",
  });
}

export const postAnnouncementSchema = announcementFields.superRefine(ctaPair);
export const updateAnnouncementSchema = announcementFields
  .extend({ announcementId: z.uuid() })
  .superRefine(ctaPair);
export const announcementIdSchema = z.object({ announcementId: z.uuid() });
export const markSeenSchema = z.object({ ids: z.array(z.uuid()).max(100) });
