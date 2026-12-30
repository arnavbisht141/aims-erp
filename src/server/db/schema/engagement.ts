import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, tstz } from "./_shared";
import { badgeCategoryEnum, badgeKindEnum } from "./enums";
import { members } from "./identity";

export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    recipientId: uuid("recipient_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    link: text("link"),
    actorId: uuid("actor_id").references(() => members.id, { onDelete: "set null" }),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    readAt: tstz("read_at"),
    emailedAt: tstz("emailed_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("notifications_recipient_read_idx").on(t.recipientId, t.readAt),
    index("notifications_created_idx").on(t.createdAt),
  ],
);

export const notificationPrefs = pgTable(
  "notification_prefs",
  {
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    category: text("category").notNull(),
    emailEnabled: boolean("email_enabled").notNull().default(true),
  },
  (t) => [primaryKey({ columns: [t.memberId, t.category] })],
);

/** One digest per member per day: the cron is idempotent. */
export const digestRuns = pgTable(
  "digest_runs",
  {
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    runDate: date("run_date").notNull(),
    sentAt: tstz("sent_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.memberId, t.runDate] })],
);

/**
 * Idempotency keys for the daily cron's reminders: one row per member per reminder, e.g.
 * `opportunity.closing:3d:<opportunityId>` or `role.expiring:<grantId>`. Inserting with
 * ON CONFLICT DO NOTHING tells the cron whether this reminder already went out.
 */
export const sentReminders = pgTable(
  "sent_reminders",
  {
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    sentAt: tstz("sent_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.memberId, t.key] }), index("sent_reminders_sent_at_idx").on(t.sentAt)],
);

export const badges = pgTable("badges", {
  key: text("key").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  artUrl: text("art_url"),
  category: badgeCategoryEnum("category").notNull(),
  kind: badgeKindEnum("kind").notNull(),
  rule: jsonb("rule").$type<Record<string, unknown>>(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
});

export const memberBadges = pgTable(
  "member_badges",
  {
    id: id(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    badgeKey: text("badge_key")
      .notNull()
      .references(() => badges.key, { onDelete: "cascade", onUpdate: "cascade" }),
    /** Tiered badges (Showed Up · 5/10/25/50). 0 for single-level badges so the unique index holds. */
    level: integer("level").notNull().default(0),
    awardedBy: uuid("awarded_by").references(() => members.id, { onDelete: "set null" }),
    message: text("message"),
    awardedAt: tstz("awarded_at").notNull().defaultNow(),
    celebratedAt: tstz("celebrated_at"),
  },
  (t) => [
    uniqueIndex("member_badges_unique").on(t.memberId, t.badgeKey, t.level),
    index("member_badges_member_idx").on(t.memberId),
  ],
);
