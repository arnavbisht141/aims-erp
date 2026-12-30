import { boolean, date, index, integer, jsonb, pgTable, primaryKey, text, uuid } from "drizzle-orm/pg-core";
import type { Audience } from "@/lib/audience";
import { createdAt, id, tstz, updatedAt } from "./_shared";
import { announcementKindEnum, contentPlatformEnum, contentStatusEnum, eventStatusEnum } from "./enums";
import { members } from "./identity";
import { projects } from "./projects";

export const announcements = pgTable(
  "announcements",
  {
    id: id(),
    title: text("title").notNull(),
    bodyMd: text("body_md").notNull().default(""),
    kind: announcementKindEnum("kind").notNull().default("normal"),
    audience: jsonb("audience").$type<Audience>().notNull(),
    pinned: boolean("pinned").notNull().default(false),
    important: boolean("important").notNull().default(false),
    ctaLabel: text("cta_label"),
    ctaUrl: text("cta_url"),
    coverUrl: text("cover_url"),
    authorId: uuid("author_id").references(() => members.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("announcements_created_idx").on(t.pinned, t.createdAt)],
);

export const REACTION_EMOJI = ["🔥", "👏", "😂", "🎉", "👀"] as const;

export const announcementReactions = pgTable(
  "announcement_reactions",
  {
    announcementId: uuid("announcement_id")
      .notNull()
      .references(() => announcements.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    emoji: text("emoji").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.announcementId, t.memberId, t.emoji] })],
);

export const announcementReads = pgTable(
  "announcement_reads",
  {
    announcementId: uuid("announcement_id")
      .notNull()
      .references(() => announcements.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    readAt: tstz("read_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.announcementId, t.memberId] })],
);

export const events = pgTable("events", {
  id: id(),
  name: text("name").notNull(),
  descriptionMd: text("description_md").notNull().default(""),
  startsOn: date("starts_on").notNull(),
  endsOn: date("ends_on").notNull(),
  venue: text("venue"),
  status: eventStatusEnum("status").notNull().default("planning"),
  createdBy: uuid("created_by").references(() => members.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const eventOrganizers = pgTable(
  "event_organizers",
  {
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.memberId] })],
);

export const volunteerSlots = pgTable("volunteer_slots", {
  id: id(),
  eventId: uuid("event_id")
    .notNull()
    .references(() => events.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  startsAt: tstz("starts_at").notNull(),
  endsAt: tstz("ends_at").notNull(),
  capacity: integer("capacity").notNull().default(1),
  createdAt: createdAt(),
});

export const volunteerSignups = pgTable(
  "volunteer_signups",
  {
    slotId: uuid("slot_id")
      .notNull()
      .references(() => volunteerSlots.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.slotId, t.memberId] })],
);

export const contentItems = pgTable(
  "content_items",
  {
    id: id(),
    title: text("title").notNull(),
    platform: contentPlatformEnum("platform").notNull(),
    plannedFor: tstz("planned_for"),
    status: contentStatusEnum("status").notNull().default("idea"),
    ownerId: uuid("owner_id").references(() => members.id, { onDelete: "set null" }),
    brief: text("brief").notNull().default(""),
    assetUrl: text("asset_url"),
    postUrl: text("post_url"),
    eventId: uuid("event_id").references(() => events.id, { onDelete: "set null" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("content_items_planned_idx").on(t.plannedFor)],
);

export const contentCollaborators = pgTable(
  "content_collaborators",
  {
    contentItemId: uuid("content_item_id")
      .notNull()
      .references(() => contentItems.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.contentItemId, t.memberId] })],
);
