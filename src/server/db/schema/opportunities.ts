import { sql } from "drizzle-orm";
import { boolean, index, integer, pgTable, primaryKey, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, tstz, updatedAt } from "./_shared";
import { applicationStatusEnum, locationKindEnum, opportunityTypeEnum } from "./enums";
import { members } from "./identity";

export const opportunities = pgTable(
  "opportunities",
  {
    id: id(),
    title: text("title").notNull(),
    organisation: text("organisation").notNull(),
    type: opportunityTypeEnum("type").notNull(),
    link: text("link").notNull(),
    deadline: tstz("deadline"),
    locationKind: locationKindEnum("location_kind").notNull().default("remote"),
    locationText: text("location_text"),
    eligibilityText: text("eligibility_text"),
    eligibleYears: integer("eligible_years")
      .array()
      .notNull()
      .default(sql`'{}'::int[]`),
    stipendText: text("stipend_text"),
    descriptionMd: text("description_md").notNull().default(""),
    tags: text("tags")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    postedBy: uuid("posted_by").references(() => members.id, { onDelete: "set null" }),
    hiddenAt: tstz("hidden_at"),
    hiddenBy: uuid("hidden_by").references(() => members.id, { onDelete: "set null" }),
    hiddenReason: text("hidden_reason"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("opportunities_deadline_idx").on(t.deadline), index("opportunities_link_idx").on(t.link)],
);

export const opportunitySaves = pgTable(
  "opportunity_saves",
  {
    opportunityId: uuid("opportunity_id")
      .notNull()
      .references(() => opportunities.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.opportunityId, t.memberId] })],
);

export const opportunityApplications = pgTable(
  "opportunity_applications",
  {
    id: id(),
    opportunityId: uuid("opportunity_id")
      .notNull()
      .references(() => opportunities.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    status: applicationStatusEnum("status").notNull().default("applied"),
    sharePublicly: boolean("share_publicly").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("opportunity_applications_unique").on(t.opportunityId, t.memberId)],
);

export const opportunityReports = pgTable(
  "opportunity_reports",
  {
    opportunityId: uuid("opportunity_id")
      .notNull()
      .references(() => opportunities.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.opportunityId, t.memberId] })],
);
