import "server-only";
import { and, asc, desc, eq, ilike, inArray, ne, or, sql, type SQL } from "drizzle-orm";
import type { ProgressStatus } from "@/lib/schemas/learning";
import { linkVariants } from "@/lib/schemas/opportunities";
import type { ResourceType, ReviewStatus } from "@/lib/schemas/resources";
import type { Tier } from "@/lib/tiers";
import { can, type Viewer } from "@/server/authz/access";
import { canEditResource } from "@/server/authz/policies";
import { resolveTier, yearOfStudy } from "@/server/authz/tier";
import { db, type Queryable } from "@/server/db";
import { outer } from "@/server/db/sql";
import { learningItems, members, resourceBookmarks, resources } from "@/server/db/schema";
import { getSettings } from "./settings";

/**
 * Resources DAL (docs/modules/05, privacy docs/03 §5.8).
 * - Published resources: everyone.
 * - Pending and declined suggestions: the submitter and `resource.review` holders only.
 * - Someone's assignment status: that person and `learning.view_all` holders only.
 */

export type PersonRef = { id: string; name: string; avatarUrl: string | null };

export function isResourceVisible(
  v: Viewer,
  r: { reviewStatus: string; submittedBy: string | null },
): boolean {
  if (r.reviewStatus === "published") return true;
  return r.submittedBy === v.memberId || can(v, "resource.review");
}

export async function canViewResourceById(v: Viewer, id: string): Promise<boolean> {
  const [r] = await db
    .select({ reviewStatus: resources.reviewStatus, submittedBy: resources.submittedBy })
    .from(resources)
    .where(eq(resources.id, id))
    .limit(1);
  return !!r && isResourceVisible(v, r);
}

export type ResourceCard = {
  id: string;
  title: string;
  description: string;
  url: string;
  type: ResourceType;
  topic: string;
  siteName: string | null;
  reviewStatus: ReviewStatus;
  createdAt: Date;
  submittedBy: PersonRef | null;
  bookmarked: boolean;
  /** The viewer's own progress, when it's assigned to them. */
  myStatus: ProgressStatus | null;
  /** Only for the submitter and reviewers. */
  declineReason: string | null;
};

/** `pending` = the review queue (reviewers); `mine` = your own suggestions in any state. */
export type ResourceView = "library" | "pending" | "mine";

export type ResourceFilters = {
  q?: string;
  type?: ResourceType;
  topic?: string;
  assigned?: boolean;
  saved?: boolean;
  view?: ResourceView;
};

function escapeLike(q: string): string {
  return `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
}

function cardColumns(v: Viewer) {
  return {
    id: resources.id,
    title: resources.title,
    description: resources.description,
    url: resources.url,
    type: resources.type,
    topic: resources.topic,
    siteName: resources.siteName,
    reviewStatus: resources.reviewStatus,
    createdAt: resources.createdAt,
    declineReason: resources.declineReason,
    submittedById: resources.submittedBy,
    submitterName: members.name,
    submitterAvatar: members.avatarUrl,
    bookmarked: sql<boolean>`exists (select 1 from ${resourceBookmarks} where ${resourceBookmarks.resourceId} = ${outer(resources.id)} and ${resourceBookmarks.memberId} = ${v.memberId})`,
    myStatus: sql<ProgressStatus | null>`(select ${learningItems.status} from ${learningItems} where ${learningItems.resourceId} = ${outer(resources.id)} and ${learningItems.memberId} = ${v.memberId} limit 1)`,
  };
}

type CardRow = {
  id: string;
  title: string;
  description: string;
  url: string;
  type: ResourceType;
  topic: string;
  siteName: string | null;
  reviewStatus: ReviewStatus;
  createdAt: Date;
  declineReason: string | null;
  submittedById: string | null;
  submitterName: string | null;
  submitterAvatar: string | null;
  bookmarked: boolean;
  myStatus: ProgressStatus | null;
};

function toCard(v: Viewer, r: CardRow): ResourceCard {
  const seesReview = r.submittedById === v.memberId || can(v, "resource.review");
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    url: r.url,
    type: r.type,
    topic: r.topic,
    siteName: r.siteName,
    reviewStatus: r.reviewStatus,
    createdAt: r.createdAt,
    submittedBy:
      r.submittedById && r.submitterName
        ? { id: r.submittedById, name: r.submitterName, avatarUrl: r.submitterAvatar }
        : null,
    bookmarked: Boolean(r.bookmarked),
    myStatus: r.myStatus ?? null,
    declineReason: seesReview ? r.declineReason : null,
  };
}

export type ResourceList = {
  items: ResourceCard[];
  /** Suggestions waiting for review: reviewers only (null for everyone else). */
  pendingCount: number | null;
  /** How many suggestions the viewer has made, in any state. */
  mineCount: number;
};

export async function listResources(viewer: Viewer, filters: ResourceFilters = {}): Promise<ResourceList> {
  const reviewer = can(viewer, "resource.review");
  const view = filters.view === "pending" && !reviewer ? "mine" : (filters.view ?? "library");
  const conds: (SQL | undefined)[] = [];
  if (view === "library") conds.push(eq(resources.reviewStatus, "published"));
  else if (view === "pending") conds.push(eq(resources.reviewStatus, "pending_review"));
  else conds.push(eq(resources.submittedBy, viewer.memberId));

  if (filters.type) conds.push(eq(resources.type, filters.type));
  if (filters.topic) conds.push(eq(resources.topic, filters.topic));
  if (filters.assigned) {
    conds.push(
      sql`exists (select 1 from ${learningItems} where ${learningItems.resourceId} = ${resources.id} and ${learningItems.memberId} = ${viewer.memberId})`,
    );
  }
  if (filters.saved) {
    conds.push(
      sql`exists (select 1 from ${resourceBookmarks} where ${resourceBookmarks.resourceId} = ${resources.id} and ${resourceBookmarks.memberId} = ${viewer.memberId})`,
    );
  }
  const q = filters.q?.trim();
  if (q) {
    const like = escapeLike(q);
    conds.push(
      or(ilike(resources.title, like), ilike(resources.description, like), ilike(resources.topic, like)),
    );
  }

  const [rows, pending, mine] = await Promise.all([
    db
      .select(cardColumns(viewer))
      .from(resources)
      .leftJoin(members, eq(members.id, resources.submittedBy))
      .where(and(...conds))
      // The review queue is first come, first served; everything else newest first (as prototyped).
      .orderBy(view === "pending" ? asc(resources.createdAt) : desc(resources.createdAt))
      .limit(500),
    reviewer ? pendingReviewCount(db) : Promise.resolve(null),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(resources)
      .where(eq(resources.submittedBy, viewer.memberId)),
  ]);

  return {
    items: rows.map((r) => toCard(viewer, r)),
    pendingCount: pending,
    mineCount: Number(mine[0]?.n ?? 0),
  };
}

async function pendingReviewCount(q: Queryable): Promise<number> {
  const [row] = await q
    .select({ n: sql<number>`count(*)::int` })
    .from(resources)
    .where(eq(resources.reviewStatus, "pending_review"));
  return Number(row?.n ?? 0);
}

export type Assignee = PersonRef & { status: ProgressStatus | null; updatedAt: Date | null };

export type ResourceDetail = ResourceCard & {
  note: string | null;
  reviewedBy: PersonRef | null;
  reviewedAt: Date | null;
  canEdit: boolean;
  canReview: boolean;
  canAssign: boolean;
  canWithdraw: boolean;
  /** The viewer's own learning item for this resource. */
  myItem: { id: string; status: ProgressStatus; dueDate: string | null } | null;
  /**
   * Who it's assigned to: for assigners (needed for "Already assigned") and `learning.view_all`.
   * Statuses are included only with `learning.view_all` (03 §5.8); otherwise `status` is null.
   */
  assignees: Assignee[] | null;
  assigneeStatusVisible: boolean;
};

export async function getResource(viewer: Viewer, id: string): Promise<ResourceDetail | null> {
  const [row] = await db
    .select({
      ...cardColumns(viewer),
      note: resources.note,
      reviewedById: resources.reviewedBy,
      reviewedAt: resources.reviewedAt,
    })
    .from(resources)
    .leftJoin(members, eq(members.id, resources.submittedBy))
    .where(eq(resources.id, id))
    .limit(1);
  if (!row || !isResourceVisible(viewer, { reviewStatus: row.reviewStatus, submittedBy: row.submittedById }))
    return null;

  const canAssign = can(viewer, "resource.assign") && row.reviewStatus === "published";
  const statusVisible = can(viewer, "learning.view_all");
  const showAssignees = (can(viewer, "resource.assign") || statusVisible) && row.reviewStatus === "published";

  const [reviewer, mine, assigneeRows] = await Promise.all([
    row.reviewedById
      ? db
          .select({ id: members.id, name: members.name, avatarUrl: members.avatarUrl })
          .from(members)
          .where(eq(members.id, row.reviewedById))
          .limit(1)
      : Promise.resolve([]),
    db
      .select({ id: learningItems.id, status: learningItems.status, dueDate: learningItems.dueDate })
      .from(learningItems)
      .where(and(eq(learningItems.resourceId, id), eq(learningItems.memberId, viewer.memberId)))
      .limit(1),
    showAssignees
      ? db
          .select({
            id: members.id,
            name: members.name,
            avatarUrl: members.avatarUrl,
            status: learningItems.status,
            updatedAt: learningItems.updatedAt,
          })
          .from(learningItems)
          .innerJoin(members, eq(members.id, learningItems.memberId))
          .where(and(eq(learningItems.resourceId, id), ne(members.status, "inactive")))
          .orderBy(asc(members.name))
      : Promise.resolve(null),
  ]);

  const isSubmitter = row.submittedById === viewer.memberId;
  return {
    ...toCard(viewer, row),
    note: row.note,
    reviewedBy: reviewer[0] ?? null,
    reviewedAt: row.reviewedAt,
    canEdit: canEditResource(viewer, { submittedBy: row.submittedById, reviewStatus: row.reviewStatus }),
    canReview: can(viewer, "resource.review"),
    canAssign,
    canWithdraw: isSubmitter && row.reviewStatus === "pending_review",
    myItem: mine[0] ?? null,
    assignees: assigneeRows
      ? assigneeRows.map((a) => ({
          id: a.id,
          name: a.name,
          avatarUrl: a.avatarUrl,
          status: statusVisible ? a.status : null,
          updatedAt: statusVisible ? a.updatedAt : null,
        }))
      : null,
    assigneeStatusVisible: statusVisible,
  };
}

export type EditableResource = {
  id: string;
  title: string;
  url: string;
  type: ResourceType;
  topic: string;
  description: string;
  note: string | null;
  reviewStatus: ReviewStatus;
};

/** Submitter while pending, or a reviewer (policy canEditResource). */
export async function getEditableResource(viewer: Viewer, id: string): Promise<EditableResource | null> {
  const [r] = await db.select().from(resources).where(eq(resources.id, id)).limit(1);
  if (!r || !isResourceVisible(viewer, r) || !canEditResource(viewer, r)) return null;
  return {
    id: r.id,
    title: r.title,
    url: r.url,
    type: r.type,
    topic: r.topic,
    description: r.description,
    note: r.note,
    reviewStatus: r.reviewStatus,
  };
}

export type AssignOption = PersonRef & { tier: Tier; yearOfStudy: number | null; assigned: boolean };

/**
 * People an assigner can pick (active members, not alumni), each marked "Already assigned".
 * Requires `resource.assign`; null otherwise. No progress data here.
 */
export async function getAssignOptions(viewer: Viewer, resourceId: string): Promise<AssignOption[] | null> {
  if (!can(viewer, "resource.assign")) return null;
  const { rollover } = await getSettings();
  const now = new Date();
  const [people, assigned] = await Promise.all([
    db
      .select({
        id: members.id,
        name: members.name,
        avatarUrl: members.avatarUrl,
        gradYear: members.gradYear,
        tierOverride: members.tierOverride,
        tierOverrideUntil: members.tierOverrideUntil,
      })
      .from(members)
      .where(eq(members.status, "active"))
      .orderBy(asc(members.name)),
    db
      .select({ memberId: learningItems.memberId })
      .from(learningItems)
      .where(eq(learningItems.resourceId, resourceId)),
  ]);
  const taken = new Set(assigned.map((a) => a.memberId));
  return people
    .map((p) => ({
      id: p.id,
      name: p.name,
      avatarUrl: p.avatarUrl,
      tier: resolveTier(p, now, rollover),
      yearOfStudy: yearOfStudy(p.gradYear, now, rollover),
      assigned: taken.has(p.id),
    }))
    .filter((p) => p.yearOfStudy !== null);
}

export type DuplicateResource =
  { kind: "visible"; id: string; title: string; reviewStatus: ReviewStatus } | { kind: "pending_elsewhere" };

/**
 * Same URL already in the library (any time). A pending suggestion the viewer can't see is
 * reported without details; a declined one they can't see isn't reported at all.
 */
export async function findDuplicateResource(
  viewer: Viewer,
  url: string,
  opts: { excludeId?: string; q?: Queryable } = {},
): Promise<DuplicateResource | null> {
  const { excludeId, q = db } = opts;
  const rows = await q
    .select({
      id: resources.id,
      title: resources.title,
      reviewStatus: resources.reviewStatus,
      submittedBy: resources.submittedBy,
    })
    .from(resources)
    .where(
      and(inArray(resources.url, linkVariants(url)), excludeId ? ne(resources.id, excludeId) : undefined),
    )
    .orderBy(desc(resources.createdAt))
    .limit(5);
  const visible = rows.find((r) => isResourceVisible(viewer, r));
  if (visible)
    return { kind: "visible", id: visible.id, title: visible.title, reviewStatus: visible.reviewStatus };
  if (rows.some((r) => r.reviewStatus === "pending_review")) return { kind: "pending_elsewhere" };
  return null;
}

/* ---------------- Home helper (contract with src/server/data/home.ts) ---------------- */

/** Suggestions waiting for review; null without `resource.review`. */
export async function getResourceReviewCount(viewer: Viewer): Promise<number | null> {
  if (!can(viewer, "resource.review")) return null;
  return pendingReviewCount(db);
}
