import { z } from "zod";
import { chipList, isValidUrl, normalisePhone, optionalText, requiredText } from "@/lib/validation";

export const LINK_PLATFORMS = [
  "github",
  "linkedin",
  "leetcode",
  "codeforces",
  "kaggle",
  "portfolio",
  "other",
] as const;
export type LinkPlatform = (typeof LINK_PLATFORMS)[number];

export const LINK_LABELS: Record<LinkPlatform, string> = {
  github: "GitHub",
  linkedin: "LinkedIn",
  leetcode: "LeetCode",
  codeforces: "Codeforces",
  kaggle: "Kaggle",
  portfolio: "Portfolio",
  other: "Other",
};

const phoneField = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    const n = normalisePhone(v);
    if (!n) {
      ctx.addIssue({ code: "custom", message: "Enter a phone number like +91 98765 43210." });
      return z.NEVER;
    }
    return n;
  });

const linksField = z
  .array(z.object({ platform: z.enum(LINK_PLATFORMS), url: z.string().trim() }))
  .max(10)
  .default([])
  .transform((links) => links.filter((l) => l.url))
  .refine(
    (links) => links.every((l) => isValidUrl(l.url)),
    "Enter full web addresses starting with https://",
  );

/** Profile edit (docs/modules/01). Grad year and tier are never self-editable. */
export const profileSchema = z.object({
  memberId: z.uuid().optional(),
  name: requiredText("Enter your display name.", 80),
  pronouns: optionalText(30),
  bio: optionalText(400),
  skills: chipList(15).refine((s) => s.length > 0, "Add at least one skill."),
  interests: chipList(15),
  links: linksField,
  phone: phoneField,
  phoneVisible: z.boolean().default(false),
  openToCollab: z.boolean().default(false),
  rollNo: optionalText(30),
});

export type ProfileInput = z.input<typeof profileSchema>;
