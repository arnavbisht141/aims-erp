import { z } from "zod";
import { optionalUrl, requiredText } from "@/lib/validation";
import { optionalLocalDateTime, optionalUuid } from "@/features/events/fields";

/** Client-safe content-calendar schemas and labels (docs/modules/09 §3; no approval step per Open C13). */
export const CONTENT_PLATFORMS = [
  "instagram_reel",
  "instagram_post",
  "instagram_story",
  "linkedin",
  "x",
  "youtube",
  "other",
] as const;
export type ContentPlatform = (typeof CONTENT_PLATFORMS)[number];

export const CONTENT_PLATFORM_LABELS: Record<ContentPlatform, string> = {
  instagram_reel: "Instagram reel",
  instagram_post: "Instagram post",
  instagram_story: "Instagram story",
  linkedin: "LinkedIn",
  x: "X",
  youtube: "YouTube",
  other: "Other",
};

/** The pipeline, in order: idea → scripting → shooting → editing → review → scheduled → posted. */
export const CONTENT_STATUSES = [
  "idea",
  "scripting",
  "shooting",
  "editing",
  "review",
  "scheduled",
  "posted",
] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

export const CONTENT_STATUS_LABELS: Record<ContentStatus, string> = {
  idea: "Idea",
  scripting: "Scripting",
  shooting: "Shooting",
  editing: "Editing",
  review: "Review",
  scheduled: "Scheduled",
  posted: "Posted",
};

const contentFields = {
  title: requiredText("Give it a working title.", 140),
  platform: z.enum(CONTENT_PLATFORMS, "Pick a platform."),
  plannedFor: optionalLocalDateTime(),
  status: z.enum(CONTENT_STATUSES).default("idea"),
  ownerId: optionalUuid,
  collaboratorIds: z.array(z.uuid()).max(10, "Ten collaborators is plenty.").default([]),
  brief: z.string().trim().max(5000, "Keep it under 5000 characters.").default(""),
  assetUrl: optionalUrl(),
  postUrl: optionalUrl(),
  eventId: optionalUuid,
  projectId: optionalUuid,
};

export const createContentSchema = z.object(contentFields);
export const updateContentSchema = z.object({ itemId: z.uuid(), ...contentFields });
export const contentStatusSchema = z.object({ itemId: z.uuid(), status: z.enum(CONTENT_STATUSES) });
export const deleteContentSchema = z.object({ itemId: z.uuid() });
