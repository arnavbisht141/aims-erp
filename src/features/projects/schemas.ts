import { z } from "zod";
import { chipList, optionalText, optionalUrl, requiredText, urlField } from "@/lib/validation";
import { MAX_LEADS, PROJECT_KINDS, PROJECT_LINK_KINDS } from "./logic";

/**
 * Validation for project forms and actions (shared, so the copy a member sees is the copy the
 * server enforces). Field errors are keyed by top-level field: a bad link shows under "Links".
 */

export const projectLinkSchema = z.object({
  kind: z.enum(PROJECT_LINK_KINDS),
  url: urlField(),
  label: optionalText(60),
});

export const openRoleSchema = z.object({
  title: requiredText("Name the role, like “Frontend dev”.", 60),
  skills: chipList(8),
  slots: z.coerce
    .number()
    .int("Slots must be a whole number.")
    .min(1, "At least 1 slot.")
    .max(10, "10 slots max."),
});

const description = z.string().trim().max(5000, "Keep it under 5000 characters.").default("");

const projectFields = {
  title: requiredText("Give your project a name.", 80),
  tagline: requiredText("Add one line on what it does.", 140),
  descriptionMd: description,
  tags: chipList(10),
  links: z.array(projectLinkSchema).max(8, "8 links max.").default([]),
};

export const proposeProjectSchema = z.object({
  ...projectFields,
  kind: z.enum(["independent", "research"], "Pick a kind."),
  roles: z.array(openRoleSchema).max(6, "6 open roles max. You can add more later.").default([]),
  fromCollabId: z.uuid().optional(),
});
export type ProposeProjectInput = z.input<typeof proposeProjectSchema>;

export const teamEntrySchema = z.object({
  memberId: z.uuid("Pick a member."),
  role: z.enum(["lead", "member"]),
  roleTitle: optionalText(60),
});

export const createAssignedProjectSchema = z.object({
  ...projectFields,
  kind: z.enum(PROJECT_KINDS).default("assigned"),
  roles: z.array(openRoleSchema).max(6, "6 open roles max. You can add more later.").default([]),
  team: z
    .array(teamEntrySchema)
    .max(30, "30 people max.")
    .refine((t) => t.some((m) => m.role === "lead"), "Pick at least one lead.")
    .refine(
      (t) => t.filter((m) => m.role === "lead").length <= MAX_LEADS,
      `A project can have at most ${MAX_LEADS} leads.`,
    )
    .refine((t) => new Set(t.map((m) => m.memberId)).size === t.length, "Someone is on the list twice."),
});
export type CreateAssignedProjectInput = z.input<typeof createAssignedProjectSchema>;

export const updateProjectSchema = z.object({
  ...projectFields,
  projectId: z.uuid(),
  kind: z.enum(PROJECT_KINDS),
});
export type UpdateProjectInput = z.input<typeof updateProjectSchema>;

export const decideProposalSchema = z
  .object({
    projectId: z.uuid(),
    decision: z.enum(["approve", "reject"]),
    reason: optionalText(500),
  })
  .refine((d) => d.decision === "approve" || !!d.reason, {
    message: "Tell them why, so they can pitch it better next time.",
    path: ["reason"],
  });

export const completeProjectSchema = z.object({
  projectId: z.uuid(),
  summary: requiredText("Sum up what you built in a line or two.", 600),
  outcome: optionalText(600),
  coverUrl: optionalUrl(),
  links: z.array(projectLinkSchema).max(8, "8 links max.").default([]),
  shareWin: z.boolean().default(false),
});
export type CompleteProjectInput = z.input<typeof completeProjectSchema>;

export const saveOpenRoleSchema = openRoleSchema.extend({
  projectId: z.uuid(),
  roleId: z.uuid().optional(),
});

export const requestToJoinSchema = z.object({
  projectId: z.uuid(),
  roleId: z.uuid("Pick a role."),
  message: optionalText(400),
});

export const milestoneSchema = z.object({
  projectId: z.uuid(),
  title: requiredText("Name the milestone.", 120),
  dueDate: z
    .string()
    .optional()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Pick a date."),
});

export const projectUpdateSchema = z.object({
  projectId: z.uuid(),
  bodyMd: requiredText("Write something first.", 2000),
});

export const importProjectsSchema = z.object({
  csv: requiredText("Paste the CSV first.", 200_000),
  dryRun: z.boolean().default(true),
});
