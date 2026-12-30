import { z } from "zod";
import { isValidUrl, optionalDateString, optionalText, requiredText } from "@/lib/validation";

/** Resources library (docs/modules/05). Copy carried over from the prototype's validateResource. */
export const RESOURCE_TYPES = ["blog", "paper", "video", "course", "documentation", "tool", "other"] as const;
export type ResourceType = (typeof RESOURCE_TYPES)[number];

export const RESOURCE_TYPE_LABELS: Record<ResourceType, string> = {
  blog: "Blog",
  paper: "Paper",
  video: "Video",
  course: "Course",
  documentation: "Docs",
  tool: "Tool",
  other: "Other",
};

export const REVIEW_STATUSES = ["published", "pending_review", "declined"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const resourceFields = z.object({
  title: requiredText("Enter a title.", 160),
  url: z
    .string()
    .trim()
    .min(1, "Enter the link to the resource.")
    .refine(isValidUrl, "Enter a full web address starting with https://"),
  type: z.enum(RESOURCE_TYPES, { error: "Choose a type." }),
  topic: requiredText("Choose a topic.", 60),
  description: optionalText(600).transform((v) => v ?? ""),
  note: optionalText(400),
});

export const suggestResourceSchema = resourceFields;
export const updateResourceSchema = resourceFields.extend({ id: z.uuid() });
export type ResourceInput = z.input<typeof resourceFields>;

export const checkResourceLinkSchema = z.object({
  url: z.string().trim().refine(isValidUrl, "Enter a full web address starting with https://"),
});

export const reviewResourceSchema = z.object({
  id: z.uuid(),
  decision: z.enum(["publish", "decline"]),
  reason: optionalText(300),
});

export const resourceIdSchema = z.object({ id: z.uuid() });
export const bookmarkResourceSchema = z.object({ id: z.uuid(), bookmarked: z.boolean() });

export const ASSIGN_GROUPS = ["first_years", "core", "custom"] as const;
export type AssignGroup = (typeof ASSIGN_GROUPS)[number];
export const ASSIGN_GROUP_LABELS: Record<AssignGroup, string> = {
  first_years: "All 1st years",
  core: "All co-heads",
  custom: "Pick people",
};

export const assignResourceSchema = z
  .object({
    resourceId: z.uuid(),
    group: z.enum(ASSIGN_GROUPS),
    memberIds: z.array(z.uuid()).max(400).default([]),
    dueDate: optionalDateString,
  })
  .refine((v) => v.group !== "custom" || v.memberIds.length > 0, {
    message: "Pick at least one person.",
    path: ["memberIds"],
  });
