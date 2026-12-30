import { pgEnum } from "drizzle-orm/pg-core";

// Stable sets live in Postgres enums. Admin-editable lists (meet types, topics, role keys) are text.
export const tierEnum = pgEnum("tier", ["member", "core", "council", "honorable"]);
export const memberStatusEnum = pgEnum("member_status", ["active", "alumni", "inactive"]);
export const linkPlatformEnum = pgEnum("link_platform", [
  "github",
  "linkedin",
  "leetcode",
  "codeforces",
  "kaggle",
  "portfolio",
  "other",
]);
export const accessRequestStatusEnum = pgEnum("access_request_status", ["pending", "approved", "declined"]);

export const meetModeEnum = pgEnum("meet_mode", ["online", "offline", "hybrid"]);
export const meetStatusEnum = pgEnum("meet_status", ["scheduled", "completed", "cancelled"]);
export const attendanceStatusEnum = pgEnum("attendance_status", ["present", "absent"]);
export const attendanceSourceEnum = pgEnum("attendance_source", [
  "meet_report",
  "text_import",
  "manual",
  "migration",
]);
export const excuseStatusEnum = pgEnum("excuse_status", ["none", "pending", "accepted", "rejected"]);
export const importSourceEnum = pgEnum("import_source", ["meet_pdf", "text", "csv_migration"]);
export const importStatusEnum = pgEnum("import_status", ["draft", "committed", "discarded"]);

export const projectKindEnum = pgEnum("project_kind", ["independent", "assigned", "research"]);
export const projectStatusEnum = pgEnum("project_status", [
  "proposed",
  "rejected",
  "active",
  "paused",
  "completed",
  "archived",
]);
export const projectMemberRoleEnum = pgEnum("project_member_role", ["lead", "member", "mentor"]);
export const openRoleStatusEnum = pgEnum("open_role_status", ["open", "filled", "closed"]);
export const joinRequestStatusEnum = pgEnum("join_request_status", [
  "pending",
  "accepted",
  "declined",
  "withdrawn",
]);
export const collabKindEnum = pgEnum("collab_kind", [
  "teammates_for_project",
  "research_partner",
  "hackathon_team",
  "study_buddy",
  "other",
]);
export const openClosedEnum = pgEnum("open_closed", ["open", "closed"]);

export const opportunityTypeEnum = pgEnum("opportunity_type", [
  "internship",
  "hackathon",
  "research",
  "fellowship",
  "competition",
  "job",
  "scholarship",
  "event",
  "other",
]);
export const locationKindEnum = pgEnum("location_kind", ["remote", "onsite", "hybrid"]);
export const applicationStatusEnum = pgEnum("application_status", [
  "applied",
  "shortlisted",
  "selected",
  "rejected",
  "withdrawn",
]);

export const resourceTypeEnum = pgEnum("resource_type", [
  "blog",
  "paper",
  "video",
  "course",
  "documentation",
  "tool",
  "other",
]);
export const reviewStatusEnum = pgEnum("review_status", ["published", "pending_review", "declined"]);
export const learningKindEnum = pgEnum("learning_kind", ["resource", "item"]);
export const progressStatusEnum = pgEnum("progress_status", ["not_started", "in_progress", "completed"]);

export const taskStatusEnum = pgEnum("task_status", ["todo", "in_progress", "done"]);
export const commentParentEnum = pgEnum("comment_parent", [
  "resource",
  "task",
  "poll",
  "project",
  "project_update",
  "opportunity",
  "meet",
  "announcement",
]);
export const resultsVisibilityEnum = pgEnum("results_visibility", ["always", "after_vote", "after_close"]);

export const announcementKindEnum = pgEnum("announcement_kind", ["normal", "win"]);
export const eventStatusEnum = pgEnum("event_status", ["planning", "live", "done"]);
export const contentPlatformEnum = pgEnum("content_platform", [
  "instagram_reel",
  "instagram_post",
  "instagram_story",
  "linkedin",
  "x",
  "youtube",
  "other",
]);
export const contentStatusEnum = pgEnum("content_status", [
  "idea",
  "scripting",
  "shooting",
  "editing",
  "review",
  "scheduled",
  "posted",
]);

export const badgeCategoryEnum = pgEnum("badge_category", [
  "attendance",
  "contribution",
  "achievement",
  "special",
]);
export const badgeKindEnum = pgEnum("badge_kind", ["auto", "manual"]);
