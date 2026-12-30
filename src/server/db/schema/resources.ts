import { sql } from "drizzle-orm";
import { date, index, pgTable, primaryKey, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, tstz, updatedAt } from "./_shared";
import { learningKindEnum, progressStatusEnum, resourceTypeEnum, reviewStatusEnum } from "./enums";
import { members } from "./identity";

export const resources = pgTable(
  "resources",
  {
    id: id(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    url: text("url").notNull(),
    type: resourceTypeEnum("type").notNull(),
    topic: text("topic").notNull(),
    note: text("note"),
    /** From the link preview (og:site_name), fetched server-side on submit. */
    siteName: text("site_name"),
    reviewStatus: reviewStatusEnum("review_status").notNull().default("pending_review"),
    declineReason: text("decline_reason"),
    submittedBy: uuid("submitted_by").references(() => members.id, { onDelete: "set null" }),
    reviewedBy: uuid("reviewed_by").references(() => members.id, { onDelete: "set null" }),
    reviewedAt: tstz("reviewed_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("resources_review_status_idx").on(t.reviewStatus),
    index("resources_topic_idx").on(t.topic),
    index("resources_url_idx").on(t.url),
  ],
);

export const resourceBookmarks = pgTable(
  "resource_bookmarks",
  {
    resourceId: uuid("resource_id")
      .notNull()
      .references(() => resources.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.resourceId, t.memberId] })],
);

/** A person's learning list: assigned resources + standalone items. Never conflate with resource review status. */
export const learningItems = pgTable(
  "learning_items",
  {
    id: id(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    kind: learningKindEnum("kind").notNull(),
    resourceId: uuid("resource_id").references(() => resources.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    dueDate: date("due_date"),
    status: progressStatusEnum("status").notNull().default("not_started"),
    assignedBy: uuid("assigned_by").references(() => members.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("learning_items_member_resource_unique")
      .on(t.memberId, t.resourceId)
      .where(sql`${t.resourceId} is not null`),
    index("learning_items_member_idx").on(t.memberId),
  ],
);
