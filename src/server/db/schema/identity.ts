import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, tstz, updatedAt } from "./_shared";
import { accessRequestStatusEnum, linkPlatformEnum, memberStatusEnum, tierEnum } from "./enums";

/** The society roster: the source of truth for who belongs. Created by the tech admin, never by sign-in. */
export const members = pgTable(
  "members",
  {
    id: id(),
    name: text("name").notNull(),
    pronouns: text("pronouns"),
    avatarUrl: text("avatar_url"),
    bio: text("bio"),
    gradYear: integer("grad_year").notNull(),
    rollNo: text("roll_no"),
    phone: text("phone"),
    phoneVisible: boolean("phone_visible").notNull().default(false),
    title: text("title"),
    status: memberStatusEnum("status").notNull().default("active"),
    isTechAdmin: boolean("is_tech_admin").notNull().default(false),
    tierOverride: tierEnum("tier_override"),
    tierOverrideReason: text("tier_override_reason"),
    tierOverrideUntil: tstz("tier_override_until"),
    openToCollab: boolean("open_to_collab").notNull().default(false),
    onboardedAt: tstz("onboarded_at"),
    lastSeenAt: tstz("last_seen_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("members_roll_no_unique")
      .on(t.rollNo)
      .where(sql`${t.rollNo} is not null`),
    index("members_name_trgm").using("gin", sql`${t.name} gin_trgm_ops`),
    index("members_status_idx").on(t.status),
  ],
);

/** The allowlist: every email allowed to sign in as a member. Lowercased and unique across the table. */
export const memberEmails = pgTable(
  "member_emails",
  {
    id: id(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    isPrimary: boolean("is_primary").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("member_emails_email_unique").on(t.email),
    index("member_emails_member_idx").on(t.memberId),
    check("member_emails_lowercase", sql`${t.email} = lower(trim(${t.email}))`),
  ],
);

export const memberSkills = pgTable(
  "member_skills",
  {
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
  },
  (t) => [primaryKey({ columns: [t.memberId, t.label] }), index("member_skills_label_idx").on(t.label)],
);

export const memberInterests = pgTable(
  "member_interests",
  {
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
  },
  (t) => [primaryKey({ columns: [t.memberId, t.label] }), index("member_interests_label_idx").on(t.label)],
);

export const memberLinks = pgTable(
  "member_links",
  {
    id: id(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    platform: linkPlatformEnum("platform").notNull(),
    url: text("url").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("member_links_member_idx").on(t.memberId)],
);

/** Names learned from attendance imports ("arnav b" → Arnav Bisht). */
export const memberAliases = pgTable(
  "member_aliases",
  {
    id: id(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    alias: text("alias").notNull(),
    source: text("source").notNull().default("attendance_import"),
    createdBy: uuid("created_by").references(() => members.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("member_aliases_alias_unique").on(t.alias),
    index("member_aliases_trgm").using("gin", sql`${t.alias} gin_trgm_ops`),
  ],
);

export const accessRequests = pgTable(
  "access_requests",
  {
    id: id(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    gradYear: integer("grad_year"),
    message: text("message"),
    status: accessRequestStatusEnum("status").notNull().default("pending"),
    decidedBy: uuid("decided_by").references(() => members.id, { onDelete: "set null" }),
    decidedAt: tstz("decided_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("access_requests_pending_email")
      .on(t.email)
      .where(sql`${t.status} = 'pending'`),
    index("access_requests_status_idx").on(t.status),
  ],
);

/** Specific roles are data: named bundles of code-defined permissions (docs/03-rbac.md §3). */
export const roleDefinitions = pgTable("role_definitions", {
  key: text("key").primaryKey(),
  label: text("label").notNull(),
  description: text("description").notNull().default(""),
  permissions: text("permissions")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  color: text("color"),
  icon: text("icon"),
  isSystem: boolean("is_system").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const memberRoles = pgTable(
  "member_roles",
  {
    id: id(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    roleKey: text("role_key")
      .notNull()
      .references(() => roleDefinitions.key, { onDelete: "restrict", onUpdate: "cascade" }),
    scope: text("scope"),
    grantedBy: uuid("granted_by").references(() => members.id, { onDelete: "set null" }),
    grantedAt: tstz("granted_at").notNull().defaultNow(),
    expiresAt: tstz("expires_at"),
    revokedAt: tstz("revoked_at"),
    revokedBy: uuid("revoked_by").references(() => members.id, { onDelete: "set null" }),
  },
  (t) => [
    uniqueIndex("member_roles_active_unique")
      .on(t.memberId, t.roleKey, sql`coalesce(${t.scope}, '')`)
      .where(sql`${t.revokedAt} is null`),
    index("member_roles_member_idx").on(t.memberId),
  ],
);

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedBy: uuid("updated_by").references(() => members.id, { onDelete: "set null" }),
  updatedAt: updatedAt(),
});

/** Append-only record of sensitive actions (docs/03-rbac.md §7.5). */
export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    actorMemberId: uuid("actor_member_id").references(() => members.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    before: jsonb("before"),
    after: jsonb("after"),
    createdAt: createdAt(),
  },
  (t) => [
    index("audit_log_entity_idx").on(t.entityType, t.entityId),
    index("audit_log_actor_idx").on(t.actorMemberId),
    index("audit_log_created_idx").on(t.createdAt),
  ],
);

/** Each committed roster CSV import: the raw text, what it did and who ran it (docs/modules/11, D-033). */
export const memberImports = pgTable(
  "member_imports",
  {
    id: id(),
    rawText: text("raw_text").notNull(),
    fileName: text("file_name"),
    /** Counts: { create, update, unchanged, error, rows }. */
    summary: jsonb("summary")
      .$type<{ create: number; update: number; unchanged: number; error: number; rows: number }>()
      .notNull(),
    validOnly: boolean("valid_only").notNull().default(false),
    createdBy: uuid("created_by").references(() => members.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("member_imports_created_idx").on(t.createdAt)],
);
