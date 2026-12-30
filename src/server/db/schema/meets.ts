import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { Audience } from "@/lib/audience";
import { createdAt, id, tstz, updatedAt } from "./_shared";
import {
  attendanceSourceEnum,
  attendanceStatusEnum,
  excuseStatusEnum,
  importSourceEnum,
  importStatusEnum,
  meetModeEnum,
  meetStatusEnum,
} from "./enums";
import { members } from "./identity";
import { projects } from "./projects";

export const meets = pgTable(
  "meets",
  {
    id: id(),
    title: text("title").notNull(),
    description: text("description"),
    type: text("type").notNull(),
    mode: meetModeEnum("mode").notNull(),
    startsAt: tstz("starts_at").notNull(),
    endsAt: tstz("ends_at").notNull(),
    location: text("location"),
    meetLink: text("meet_link"),
    audience: jsonb("audience").$type<Audience>().notNull(),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    countsTowardStats: boolean("counts_toward_stats").notNull().default(true),
    /** Minimum minutes in an online meet to count as present. Null = the settings default. */
    presentThresholdMinutes: integer("present_threshold_minutes"),
    status: meetStatusEnum("status").notNull().default("scheduled"),
    createdBy: uuid("created_by").references(() => members.id, { onDelete: "set null" }),
    finalizedAt: tstz("finalized_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("meets_starts_at_idx").on(t.startsAt), index("meets_project_idx").on(t.projectId)],
);

export const meetCustomAudience = pgTable(
  "meet_custom_audience",
  {
    meetId: uuid("meet_id")
      .notNull()
      .references(() => meets.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.meetId, t.memberId] })],
);

export const attendanceImports = pgTable(
  "attendance_imports",
  {
    id: id(),
    meetId: uuid("meet_id").references(() => meets.id, { onDelete: "cascade" }),
    source: importSourceEnum("source").notNull(),
    rawText: text("raw_text").notNull(),
    fileName: text("file_name"),
    /** Candidate rows + match results + reviewer decisions. Shape: ImportDraft in services/attendance. */
    parsed: jsonb("parsed").$type<unknown>(),
    status: importStatusEnum("status").notNull().default("draft"),
    createdBy: uuid("created_by").references(() => members.id, { onDelete: "set null" }),
    committedBy: uuid("committed_by").references(() => members.id, { onDelete: "set null" }),
    committedAt: tstz("committed_at"),
    createdAt: createdAt(),
  },
  (t) => [index("attendance_imports_meet_idx").on(t.meetId)],
);

export const attendanceRecords = pgTable(
  "attendance_records",
  {
    id: id(),
    meetId: uuid("meet_id")
      .notNull()
      .references(() => meets.id, { onDelete: "cascade" }),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    status: attendanceStatusEnum("status").notNull(),
    source: attendanceSourceEnum("source").notNull(),
    durationMinutes: integer("duration_minutes"),
    /**
     * Was this member in the meet's expected audience when attendance was finalised? Present
     * records with `expected = false` are "extras" (fine, but they don't count toward stats).
     */
    expected: boolean("expected").notNull().default(true),
    excuseStatus: excuseStatusEnum("excuse_status").notNull().default("none"),
    excuseReason: text("excuse_reason"),
    excuseCategory: text("excuse_category"),
    excuseSubmittedAt: tstz("excuse_submitted_at"),
    excuseReviewedBy: uuid("excuse_reviewed_by").references(() => members.id, { onDelete: "set null" }),
    excuseReviewedAt: tstz("excuse_reviewed_at"),
    excuseReviewNote: text("excuse_review_note"),
    importId: uuid("import_id").references(() => attendanceImports.id, { onDelete: "set null" }),
    markedBy: uuid("marked_by").references(() => members.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("attendance_records_meet_member_unique").on(t.meetId, t.memberId),
    index("attendance_records_member_idx").on(t.memberId),
    index("attendance_records_excuse_idx")
      .on(t.excuseStatus)
      .where(sql`${t.excuseStatus} = 'pending'`),
  ],
);

export const meetDocuments = pgTable(
  "meet_documents",
  {
    id: id(),
    meetId: uuid("meet_id")
      .notNull()
      .references(() => meets.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    url: text("url").notNull(),
    kind: text("kind").notNull().default("other"),
    createdBy: uuid("created_by").references(() => members.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("meet_documents_meet_idx").on(t.meetId)],
);

export const meetMinutes = pgTable("meet_minutes", {
  meetId: uuid("meet_id")
    .primaryKey()
    .references(() => meets.id, { onDelete: "cascade" }),
  bodyMd: text("body_md").notNull().default(""),
  updatedBy: uuid("updated_by").references(() => members.id, { onDelete: "set null" }),
  updatedAt: updatedAt(),
});
