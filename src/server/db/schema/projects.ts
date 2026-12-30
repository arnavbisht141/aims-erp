import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, tstz, updatedAt } from "./_shared";
import {
  collabKindEnum,
  joinRequestStatusEnum,
  openClosedEnum,
  openRoleStatusEnum,
  projectKindEnum,
  projectMemberRoleEnum,
  projectStatusEnum,
} from "./enums";
import { members } from "./identity";
import { opportunities } from "./opportunities";

export const projects = pgTable(
  "projects",
  {
    id: id(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    tagline: text("tagline").notNull().default(""),
    descriptionMd: text("description_md").notNull().default(""),
    kind: projectKindEnum("kind").notNull(),
    status: projectStatusEnum("status").notNull().default("proposed"),
    rejectionReason: text("rejection_reason"),
    coverUrl: text("cover_url"),
    showcaseSummary: text("showcase_summary"),
    outcome: text("outcome"),
    isPublic: boolean("is_public").notNull().default(false),
    proposedBy: uuid("proposed_by").references(() => members.id, { onDelete: "set null" }),
    approvedBy: uuid("approved_by").references(() => members.id, { onDelete: "set null" }),
    approvedAt: tstz("approved_at"),
    startedAt: tstz("started_at"),
    completedAt: tstz("completed_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("projects_slug_unique").on(t.slug), index("projects_status_idx").on(t.status)],
);

export const projectMembers = pgTable(
  "project_members",
  {
    id: id(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    role: projectMemberRoleEnum("role").notNull(),
    roleTitle: text("role_title"),
    joinedAt: tstz("joined_at").notNull().defaultNow(),
    leftAt: tstz("left_at"),
  },
  (t) => [
    uniqueIndex("project_members_active_unique")
      .on(t.projectId, t.memberId)
      .where(sql`${t.leftAt} is null`),
    index("project_members_member_idx").on(t.memberId),
  ],
);

export const projectTags = pgTable(
  "project_tags",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.label] }), index("project_tags_label_idx").on(t.label)],
);

export const projectLinks = pgTable(
  "project_links",
  {
    id: id(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    kind: text("kind").notNull().default("other"),
    url: text("url").notNull(),
    label: text("label"),
    createdAt: createdAt(),
  },
  (t) => [index("project_links_project_idx").on(t.projectId)],
);

/** Open roles: slots people can request to join. */
export const projectRoles = pgTable(
  "project_roles",
  {
    id: id(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    skills: text("skills")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    slots: integer("slots").notNull().default(1),
    status: openRoleStatusEnum("status").notNull().default("open"),
    createdAt: createdAt(),
  },
  (t) => [index("project_roles_project_idx").on(t.projectId, t.status)],
);

export const joinRequests = pgTable(
  "join_requests",
  {
    id: id(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    projectRoleId: uuid("project_role_id").references(() => projectRoles.id, { onDelete: "set null" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    message: text("message"),
    status: joinRequestStatusEnum("status").notNull().default("pending"),
    decidedBy: uuid("decided_by").references(() => members.id, { onDelete: "set null" }),
    decidedAt: tstz("decided_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("join_requests_pending_unique")
      .on(t.projectId, t.memberId)
      .where(sql`${t.status} = 'pending'`),
    index("join_requests_project_status_idx").on(t.projectId, t.status),
    index("join_requests_member_idx").on(t.memberId),
  ],
);

export const projectMilestones = pgTable(
  "project_milestones",
  {
    id: id(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    dueDate: date("due_date"),
    doneAt: tstz("done_at"),
    createdAt: createdAt(),
  },
  (t) => [index("project_milestones_project_idx").on(t.projectId)],
);

export const projectUpdates = pgTable(
  "project_updates",
  {
    id: id(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    authorId: uuid("author_id").references(() => members.id, { onDelete: "set null" }),
    bodyMd: text("body_md").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("project_updates_project_idx").on(t.projectId, t.createdAt)],
);

export const collabPosts = pgTable(
  "collab_posts",
  {
    id: id(),
    authorId: uuid("author_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    kind: collabKindEnum("kind").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    skills: text("skills")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    commitment: text("commitment"),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    opportunityId: uuid("opportunity_id").references(() => opportunities.id, { onDelete: "set null" }),
    status: openClosedEnum("status").notNull().default("open"),
    expiresAt: tstz("expires_at").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("collab_posts_status_idx").on(t.status, t.expiresAt),
    index("collab_posts_author_idx").on(t.authorId),
  ],
);

export const collabInterests = pgTable(
  "collab_interests",
  {
    postId: uuid("post_id")
      .notNull()
      .references(() => collabPosts.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.postId, t.memberId] }),
    index("collab_interests_member_idx").on(t.memberId),
  ],
);
