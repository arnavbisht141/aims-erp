import { z } from "zod";
import { PERMISSIONS } from "@/server/authz/permissions";
import { HANDOVER_ITEMS } from "@/lib/settings";
import { TIERS } from "@/lib/tiers";
import { emailField, normalisePhone, optionalDateString, optionalText, requiredText } from "@/lib/validation";

/**
 * Admin console validation (docs/modules/11). Pure Zod, shared by the forms and the server actions,
 * so the copy a tech admin sees is the same whether the browser or the server catches the mistake.
 */

export const gradYearField = z.coerce
  .number({ message: "Enter a graduation year, like 2029." })
  .int("Enter a graduation year, like 2029.")
  .min(2000, "Enter a graduation year, like 2029.")
  .max(2100, "Enter a graduation year, like 2029.");

/** Roll numbers are stored uppercased without spaces ("2K22/CO/123"). Empty → null. */
export const rollNoField = z
  .string()
  .trim()
  .max(24, "That roll number looks too long.")
  .optional()
  .transform((v) => (v ? v.toUpperCase().replace(/\s+/g, "") : null));

export const phoneField = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    const phone = normalisePhone(v);
    if (!phone) {
      ctx.addIssue({
        code: "custom",
        message: "Enter a 10-digit mobile number, or one with a country code like +91.",
      });
      return z.NEVER;
    }
    return phone;
  });

/** Up to 6 extra emails, lowercased and deduped. */
export const emailListField = z
  .array(z.string())
  .max(6, "Keep it to 6 emails.")
  .default([])
  .transform((list) => [...new Set(list.map((e) => e.trim().toLowerCase()).filter(Boolean))])
  .pipe(z.array(z.email("Enter valid email addresses, such as name@example.com.")));

export const memberIdField = z.uuid("Pick a member.");

export const addMemberSchema = z.object({
  name: requiredText("Enter their name.", 80),
  email: emailField,
  altEmails: emailListField,
  gradYear: gradYearField,
  rollNo: rollNoField,
  phone: phoneField,
  title: optionalText(60),
});

export const updateMemberSchema = z.object({
  memberId: memberIdField,
  name: requiredText("Enter their name.", 80),
  gradYear: gradYearField,
  rollNo: rollNoField,
  phone: phoneField,
  title: optionalText(60),
});

export const memberEmailSchema = z.object({ memberId: memberIdField, email: emailField });

export const memberStatusSchema = z.object({
  memberId: memberIdField,
  status: z.enum(["active", "inactive"]),
});

export const importMembersSchema = z.object({
  csv: z
    .string()
    .min(1, "Paste the CSV or pick a file.")
    .max(500_000, "That file is too big. Split it into smaller files."),
  fileName: z.string().trim().max(200).optional(),
  commit: z.boolean().default(false),
  validOnly: z.boolean().default(false),
});

export const decideAccessRequestSchema = z.object({
  id: z.uuid(),
  decision: z.enum(["approve", "decline"]),
  name: z.string().trim().max(80).optional(),
  gradYear: z.coerce.number().int().min(2000).max(2100).optional(),
});

export const tierOverrideSchema = z
  .object({
    memberId: memberIdField,
    tier: z.enum(TIERS).nullable(),
    reason: optionalText(200),
    until: optionalDateString,
  })
  .superRefine((v, ctx) => {
    if (v.tier && !v.reason)
      ctx.addIssue({
        code: "custom",
        path: ["reason"],
        message: "Say why, e.g. lateral entry or acting council.",
      });
  });

export const techAdminSchema = z.object({ memberId: memberIdField, value: z.boolean() });

export const ROLE_KEY_PATTERN = /^[a-z][a-z0-9_]{2,39}$/;

export const roleDefinitionSchema = z.object({
  mode: z.enum(["create", "update"]),
  key: z
    .string()
    .trim()
    .regex(ROLE_KEY_PATTERN, "Use 3–40 lowercase letters, numbers or underscores, starting with a letter."),
  label: requiredText("Give the role a name.", 60),
  description: z.string().trim().max(200, "Keep it under 200 characters.").default(""),
  permissions: z
    .array(z.enum(PERMISSIONS, "That isn't a permission this app knows."))
    .min(1, "Pick at least one permission.")
    .transform((list) => [...new Set(list)]),
});

export const grantRoleSchema = z
  .object({
    memberId: memberIdField,
    roleKey: z.string().trim().min(1, "Pick a role."),
    expiry: z.enum(["rollover", "permanent", "date"]),
    until: optionalDateString,
  })
  .superRefine((v, ctx) => {
    if (v.expiry === "date" && !v.until)
      ctx.addIssue({ code: "custom", path: ["until"], message: "Pick the last day they hold the role." });
  });

export const revokeRoleSchema = z.object({ grantId: z.uuid() });

const HANDOVER_IDS = HANDOVER_ITEMS.map((i) => i.id) as [string, ...string[]];

export const handoverItemSchema = z.object({
  itemId: z.enum(HANDOVER_IDS),
  done: z.boolean(),
  note: z.string().max(1000, "Keep notes under 1000 characters.").default(""),
});

export const recordHandoverSchema = z.object({ note: optionalText(2000) });

export const awardBadgeSchema = z
  .object({
    memberId: memberIdField,
    badgeKey: z.string().trim().optional(),
    newBadgeName: z.string().trim().max(60, "Keep the name under 60 characters.").optional(),
    message: requiredText("Write a line about why they earned it.", 280),
  })
  .superRefine((v, ctx) => {
    if (!v.badgeKey && !v.newBadgeName)
      ctx.addIssue({ code: "custom", path: ["badgeKey"], message: "Pick a badge or name a new one." });
  });
