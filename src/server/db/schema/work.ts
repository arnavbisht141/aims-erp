import { sql } from "drizzle-orm";
import {
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { Audience } from "@/lib/audience";
import { createdAt, id, tstz, updatedAt } from "./_shared";
import { commentParentEnum, openClosedEnum, resultsVisibilityEnum, taskStatusEnum } from "./enums";
import { members } from "./identity";

export const tasks = pgTable(
  "tasks",
  {
    id: id(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    assigneeId: uuid("assignee_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    createdBy: uuid("created_by").references(() => members.id, { onDelete: "set null" }),
    status: taskStatusEnum("status").notNull().default("todo"),
    dueDate: date("due_date"),
    /** Optional context: project, meet, event, content_item, poll, resource. */
    contextType: text("context_type"),
    contextId: uuid("context_id"),
    completedAt: tstz("completed_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("tasks_assignee_status_idx").on(t.assigneeId, t.status),
    index("tasks_context_idx").on(t.contextType, t.contextId),
  ],
);

export const comments = pgTable(
  "comments",
  {
    id: id(),
    parentType: commentParentEnum("parent_type").notNull(),
    parentId: uuid("parent_id").notNull(),
    authorId: uuid("author_id").references(() => members.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    editedAt: tstz("edited_at"),
    deletedAt: tstz("deleted_at"),
    deletedBy: uuid("deleted_by").references(() => members.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("comments_parent_idx").on(t.parentType, t.parentId)],
);

export const mentions = pgTable(
  "mentions",
  {
    commentId: uuid("comment_id")
      .notNull()
      .references(() => comments.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.commentId, t.memberId] })],
);

export const polls = pgTable("polls", {
  id: id(),
  question: text("question").notNull(),
  description: text("description").notNull().default(""),
  resultsVisibility: resultsVisibilityEnum("results_visibility").notNull().default("after_vote"),
  audience: jsonb("audience").$type<Audience>().notNull(),
  closesAt: tstz("closes_at"),
  status: openClosedEnum("status").notNull().default("open"),
  outcome: text("outcome"),
  createdBy: uuid("created_by").references(() => members.id, { onDelete: "set null" }),
  closedAt: tstz("closed_at"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const pollOptions = pgTable(
  "poll_options",
  {
    id: id(),
    pollId: uuid("poll_id")
      .notNull()
      .references(() => polls.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    position: integer("position").notNull(),
  },
  (t) => [
    uniqueIndex("poll_options_label_unique").on(t.pollId, sql`lower(${t.label})`),
    unique("poll_options_poll_id_id_unique").on(t.pollId, t.id),
  ],
);

/** One vote per person per poll, final, enforced by the DB (docs/modules/07). */
export const pollVotes = pgTable(
  "poll_votes",
  {
    id: id(),
    pollId: uuid("poll_id")
      .notNull()
      .references(() => polls.id, { onDelete: "cascade" }),
    optionId: uuid("option_id").notNull(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    votedAt: tstz("voted_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("poll_votes_one_per_member").on(t.pollId, t.memberId),
    // The option must belong to the same poll.
    foreignKey({
      name: "poll_votes_option_fk",
      columns: [t.pollId, t.optionId],
      foreignColumns: [pollOptions.pollId, pollOptions.id],
    }).onDelete("cascade"),
  ],
);
