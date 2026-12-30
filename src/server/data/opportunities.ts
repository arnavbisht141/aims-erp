import "server-only";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import {
  DUPLICATE_WINDOW_DAYS,
  linkVariants,
  type ApplicationStatus,
  type LocationKind,
  type OpportunityType,
  type ReportReason,
} from "@/lib/schemas/opportunities";
import { can, type Viewer } from "@/server/authz/access";
import { canEditOpportunity } from "@/server/authz/policies";
import { db, type Queryable } from "@/server/db";
import { outer } from "@/server/db/sql";
import {
  collabPosts,
  members,
  opportunities,
  opportunityApplications,
  opportunityReports,
  opportunitySaves,
} from "@/server/db/schema";

/**
 * Opportunities DAL (docs/modules/04, privacy docs/03 §5.6).
 * - Hidden posts disappear for everyone but the poster and moderators.
 * - "Expired" is computed from the deadline, never stored.
 * - Application details (who applied, outcomes) go only to the applicant and
 *   `opportunity.view_applications`; everyone else gets aggregates.
 */

const DAY = 86_400_000;
const ts = (d: Date) => sql`${d.toISOString()}::timestamptz`;

export type PersonRef = { id: string; name: string; avatarUrl: string | null };

export function isOpportunityVisible(
  v: Viewer,
  o: { hiddenAt: Date | null; postedBy: string | null },
): boolean {
  if (!o.hiddenAt) return true;
  return o.postedBy === v.memberId || can(v, "opportunity.moderate");
}

export async function canViewOpportunityById(v: Viewer, id: string): Promise<boolean> {
  const [o] = await db
    .select({ hiddenAt: opportunities.hiddenAt, postedBy: opportunities.postedBy })
    .from(opportunities)
    .where(eq(opportunities.id, id))
    .limit(1);
  return !!o && isOpportunityVisible(v, o);
}

export type OpportunityListItem = {
  id: string;
  title: string;
  organisation: string;
  type: OpportunityType;
  link: string;
  deadline: Date | null;
  locationKind: LocationKind;
  locationText: string | null;
  eligibleYears: number[];
  tags: string[];
  createdAt: Date;
  hidden: boolean;
  expired: boolean;
  saved: boolean;
  saveCount: number;
  appliedCount: number;
  /** The viewer's own application status (their own data). */
  myStatus: ApplicationStatus | null;
  /** Moderators only; null for everyone else. */
  reportCount: number | null;
};

export type OpportunityFilters = {
  q?: string;
  type?: OpportunityType;
  tag?: string;
  remote?: boolean;
  saved?: boolean;
  applied?: boolean;
  eligible?: boolean;
  expired?: boolean;
  /** Moderators: only hidden posts. */
  hidden?: boolean;
  /** Moderators: only posts with reports. */
  reported?: boolean;
};

function escapeLike(q: string): string {
  return `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
}

function listColumns(v: Viewer, now: Date) {
  const moderator = can(v, "opportunity.moderate");
  return {
    id: opportunities.id,
    title: opportunities.title,
    organisation: opportunities.organisation,
    type: opportunities.type,
    link: opportunities.link,
    deadline: opportunities.deadline,
    locationKind: opportunities.locationKind,
    locationText: opportunities.locationText,
    eligibleYears: opportunities.eligibleYears,
    tags: opportunities.tags,
    createdAt: opportunities.createdAt,
    hiddenAt: opportunities.hiddenAt,
    expired: sql<boolean>`(${opportunities.deadline} is not null and ${opportunities.deadline} <= ${ts(now)})`,
    saved: sql<boolean>`exists (select 1 from ${opportunitySaves} where ${opportunitySaves.opportunityId} = ${outer(opportunities.id)} and ${opportunitySaves.memberId} = ${v.memberId})`,
    saveCount: sql<number>`(select count(*)::int from ${opportunitySaves} where ${opportunitySaves.opportunityId} = ${outer(opportunities.id)})`,
    appliedCount: sql<number>`(select count(*)::int from ${opportunityApplications} where ${opportunityApplications.opportunityId} = ${outer(opportunities.id)} and ${opportunityApplications.status} <> 'withdrawn')`,
    myStatus: sql<ApplicationStatus | null>`(select ${opportunityApplications.status} from ${opportunityApplications} where ${opportunityApplications.opportunityId} = ${outer(opportunities.id)} and ${opportunityApplications.memberId} = ${v.memberId})`,
    reportCount: moderator
      ? sql<
          number | null
        >`(select count(*)::int from ${opportunityReports} where ${opportunityReports.opportunityId} = ${outer(opportunities.id)})`
      : sql<number | null>`null::int`,
  };
}

type ListRow = {
  id: string;
  title: string;
  organisation: string;
  type: OpportunityType;
  link: string;
  deadline: Date | null;
  locationKind: LocationKind;
  locationText: string | null;
  eligibleYears: number[];
  tags: string[];
  createdAt: Date;
  hiddenAt: Date | null;
  expired: boolean;
  saved: boolean;
  saveCount: number;
  appliedCount: number;
  myStatus: ApplicationStatus | null;
  reportCount: number | null;
};

function toListItem(r: ListRow): OpportunityListItem {
  return {
    id: r.id,
    title: r.title,
    organisation: r.organisation,
    type: r.type,
    link: r.link,
    deadline: r.deadline,
    locationKind: r.locationKind,
    locationText: r.locationText,
    eligibleYears: r.eligibleYears,
    tags: r.tags,
    createdAt: r.createdAt,
    hidden: r.hiddenAt !== null,
    expired: Boolean(r.expired),
    saved: Boolean(r.saved),
    saveCount: Number(r.saveCount ?? 0),
    appliedCount: Number(r.appliedCount ?? 0),
    myStatus: r.myStatus ?? null,
    reportCount: r.reportCount === null ? null : Number(r.reportCount),
  };
}

/** Rows the viewer may see at all: not hidden, or theirs, or (moderators) anything. */
function visibilityCond(v: Viewer): SQL | undefined {
  if (can(v, "opportunity.moderate")) return undefined;
  return or(isNull(opportunities.hiddenAt), eq(opportunities.postedBy, v.memberId));
}

export type OpportunityList = {
  items: OpportunityListItem[];
  /** Active posts closing in the next 7 days (shown as a strip above an unfiltered list). */
  closingThisWeek: OpportunityListItem[];
  popularTags: string[];
  /** Moderators only: posts with at least one report / hidden posts. */
  moderation: { reported: number; hidden: number } | null;
};

export async function listOpportunities(
  viewer: Viewer,
  filters: OpportunityFilters = {},
  now = new Date(),
): Promise<OpportunityList> {
  const moderator = can(viewer, "opportunity.moderate");
  const conds: (SQL | undefined)[] = [];

  // Hidden posts: gone for everyone else; the poster still sees theirs (marked) so they know why.
  if (moderator && filters.hidden) conds.push(isNotNull(opportunities.hiddenAt));
  else conds.push(or(isNull(opportunities.hiddenAt), eq(opportunities.postedBy, viewer.memberId)));

  if (!filters.expired) conds.push(or(isNull(opportunities.deadline), gt(opportunities.deadline, now)));
  if (filters.type) conds.push(eq(opportunities.type, filters.type));
  if (filters.remote) conds.push(eq(opportunities.locationKind, "remote"));
  if (filters.tag) {
    conds.push(
      sql`exists (select 1 from unnest(${opportunities.tags}) as t(tag) where lower(t.tag) = ${filters.tag.toLowerCase()})`,
    );
  }
  if (filters.saved) {
    conds.push(
      sql`exists (select 1 from ${opportunitySaves} where ${opportunitySaves.opportunityId} = ${opportunities.id} and ${opportunitySaves.memberId} = ${viewer.memberId})`,
    );
  }
  if (filters.applied) {
    conds.push(
      sql`exists (select 1 from ${opportunityApplications} where ${opportunityApplications.opportunityId} = ${opportunities.id} and ${opportunityApplications.memberId} = ${viewer.memberId})`,
    );
  }
  if (filters.eligible) {
    // Empty eligible_years = open to everyone. Alumni (no year of study) only see open ones.
    conds.push(
      viewer.yearOfStudy === null
        ? sql`cardinality(${opportunities.eligibleYears}) = 0`
        : sql`(cardinality(${opportunities.eligibleYears}) = 0 or ${viewer.yearOfStudy}::int = any(${opportunities.eligibleYears}))`,
    );
  }
  if (moderator && filters.reported) {
    conds.push(
      sql`exists (select 1 from ${opportunityReports} where ${opportunityReports.opportunityId} = ${opportunities.id})`,
    );
  }
  const q = filters.q?.trim();
  if (q) {
    const like = escapeLike(q);
    conds.push(
      or(
        ilike(opportunities.title, like),
        ilike(opportunities.organisation, like),
        ilike(opportunities.descriptionMd, like),
        sql`array_to_string(${opportunities.tags}, ' ') ilike ${like}`,
      ),
    );
  }

  const rows = await db
    .select(listColumns(viewer, now))
    .from(opportunities)
    .where(and(...conds))
    .orderBy(
      // Open first, soonest deadline first, rolling after dated ones; then closed, most recent first.
      sql`(${opportunities.deadline} is not null and ${opportunities.deadline} <= ${ts(now)}) asc`,
      sql`case when ${opportunities.deadline} > ${ts(now)} then ${opportunities.deadline} end asc nulls last`,
      sql`${opportunities.deadline} desc nulls last`,
      desc(opportunities.createdAt),
    )
    .limit(300);
  const items = rows.map(toListItem);

  const weekEnd = new Date(now.getTime() + 7 * DAY);
  const closingThisWeek = items
    .filter((o) => !o.hidden && o.deadline && o.deadline > now && o.deadline <= weekEnd)
    .slice(0, 8);

  const [tagRows, moderation] = await Promise.all([
    db
      .select({ tag: sql<string>`min(t.tag)`, n: sql<number>`count(*)::int` })
      .from(sql`${opportunities}, unnest(${opportunities.tags}) as t(tag)`)
      .where(
        and(
          isNull(opportunities.hiddenAt),
          or(isNull(opportunities.deadline), gt(opportunities.deadline, now)),
        ),
      )
      .groupBy(sql`lower(t.tag)`)
      .orderBy(sql`count(*) desc`, sql`min(t.tag)`)
      .limit(10),
    moderator ? moderationCounts() : Promise.resolve(null),
  ]);

  return { items, closingThisWeek, popularTags: tagRows.map((t) => t.tag), moderation };
}

async function moderationCounts(): Promise<{ reported: number; hidden: number }> {
  const [[reported], [hidden]] = await Promise.all([
    db
      .select({ n: sql<number>`count(distinct ${opportunityReports.opportunityId})::int` })
      .from(opportunityReports)
      .innerJoin(
        opportunities,
        and(eq(opportunities.id, opportunityReports.opportunityId), isNull(opportunities.hiddenAt)),
      ),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(opportunities)
      .where(isNotNull(opportunities.hiddenAt)),
  ]);
  return { reported: Number(reported?.n ?? 0), hidden: Number(hidden?.n ?? 0) };
}

export type ApplicationRow = {
  member: PersonRef;
  status: ApplicationStatus;
  updatedAt: Date;
  sharePublicly: boolean;
};

export type OpportunityDetail = OpportunityListItem & {
  descriptionMd: string;
  eligibilityText: string | null;
  stipendText: string | null;
  postedBy: PersonRef | null;
  /** Only for the poster and moderators. */
  hiddenReason: string | null;
  canEdit: boolean;
  canModerate: boolean;
  myApplication: { status: ApplicationStatus; sharePublicly: boolean; updatedAt: Date } | null;
  /** Aggregates: visible to everyone who can see the post. */
  stats: { applied: number; shortlisted: number; selected: number };
  /** People who chose to share their "selected" win. Public by their consent. */
  publicWins: PersonRef[];
  /** Full list with outcomes: only `opportunity.view_applications`. */
  applications: ApplicationRow[] | null;
  lookingForTeam: number;
  /** Moderators only. */
  reports: { reason: ReportReason; count: number }[] | null;
  myReport: ReportReason | null;
};

const STATUS_ORDER: Record<ApplicationStatus, number> = {
  selected: 0,
  shortlisted: 1,
  applied: 2,
  rejected: 3,
  withdrawn: 4,
};

export async function getOpportunity(
  viewer: Viewer,
  id: string,
  now = new Date(),
): Promise<OpportunityDetail | null> {
  const vis = visibilityCond(viewer);
  const [row] = await db
    .select({
      ...listColumns(viewer, now),
      descriptionMd: opportunities.descriptionMd,
      eligibilityText: opportunities.eligibilityText,
      stipendText: opportunities.stipendText,
      hiddenReason: opportunities.hiddenReason,
      postedById: opportunities.postedBy,
      posterName: members.name,
      posterAvatar: members.avatarUrl,
    })
    .from(opportunities)
    .leftJoin(members, eq(members.id, opportunities.postedBy))
    .where(and(eq(opportunities.id, id), vis))
    .limit(1);
  if (!row) return null;

  const canEdit = canEditOpportunity(viewer, { postedBy: row.postedById });
  const canModerate = can(viewer, "opportunity.moderate");
  const seesApplications = can(viewer, "opportunity.view_applications");

  const [statRows, mine, wins, applications, team, reports, myReport] = await Promise.all([
    db
      .select({ status: opportunityApplications.status, n: sql<number>`count(*)::int` })
      .from(opportunityApplications)
      .where(eq(opportunityApplications.opportunityId, id))
      .groupBy(opportunityApplications.status),
    db
      .select({
        status: opportunityApplications.status,
        sharePublicly: opportunityApplications.sharePublicly,
        updatedAt: opportunityApplications.updatedAt,
      })
      .from(opportunityApplications)
      .where(
        and(
          eq(opportunityApplications.opportunityId, id),
          eq(opportunityApplications.memberId, viewer.memberId),
        ),
      )
      .limit(1),
    db
      .select({ id: members.id, name: members.name, avatarUrl: members.avatarUrl })
      .from(opportunityApplications)
      .innerJoin(members, eq(members.id, opportunityApplications.memberId))
      .where(
        and(
          eq(opportunityApplications.opportunityId, id),
          eq(opportunityApplications.status, "selected"),
          eq(opportunityApplications.sharePublicly, true),
        ),
      )
      .orderBy(asc(opportunityApplications.updatedAt)),
    seesApplications
      ? db
          .select({
            id: members.id,
            name: members.name,
            avatarUrl: members.avatarUrl,
            status: opportunityApplications.status,
            updatedAt: opportunityApplications.updatedAt,
            sharePublicly: opportunityApplications.sharePublicly,
          })
          .from(opportunityApplications)
          .innerJoin(members, eq(members.id, opportunityApplications.memberId))
          .where(eq(opportunityApplications.opportunityId, id))
      : Promise.resolve(null),
    db
      .select({ n: sql<number>`count(distinct ${collabPosts.authorId})::int` })
      .from(collabPosts)
      .where(
        and(
          eq(collabPosts.opportunityId, id),
          eq(collabPosts.status, "open"),
          gt(collabPosts.expiresAt, now),
        ),
      ),
    canModerate
      ? db
          .select({ reason: opportunityReports.reason, n: sql<number>`count(*)::int` })
          .from(opportunityReports)
          .where(eq(opportunityReports.opportunityId, id))
          .groupBy(opportunityReports.reason)
      : Promise.resolve(null),
    db
      .select({ reason: opportunityReports.reason })
      .from(opportunityReports)
      .where(and(eq(opportunityReports.opportunityId, id), eq(opportunityReports.memberId, viewer.memberId)))
      .limit(1),
  ]);

  const count = (s: ApplicationStatus) => Number(statRows.find((r) => r.status === s)?.n ?? 0);
  const applied = statRows.filter((r) => r.status !== "withdrawn").reduce((a, r) => a + Number(r.n), 0);

  return {
    ...toListItem(row),
    descriptionMd: row.descriptionMd,
    eligibilityText: row.eligibilityText,
    stipendText: row.stipendText,
    postedBy:
      row.postedById && row.posterName
        ? { id: row.postedById, name: row.posterName, avatarUrl: row.posterAvatar }
        : null,
    hiddenReason: canEdit ? row.hiddenReason : null,
    canEdit,
    canModerate,
    myApplication: mine[0] ?? null,
    stats: { applied, shortlisted: count("shortlisted"), selected: count("selected") },
    publicWins: wins,
    applications: applications
      ? applications
          .map((a) => ({
            member: { id: a.id, name: a.name, avatarUrl: a.avatarUrl },
            status: a.status,
            updatedAt: a.updatedAt,
            sharePublicly: a.sharePublicly,
          }))
          .sort(
            (a, b) =>
              STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
              b.updatedAt.getTime() - a.updatedAt.getTime(),
          )
      : null,
    lookingForTeam: Number(team[0]?.n ?? 0),
    reports: reports ? reports.map((r) => ({ reason: r.reason as ReportReason, count: Number(r.n) })) : null,
    myReport: (myReport[0]?.reason as ReportReason | undefined) ?? null,
  };
}

export type EditableOpportunity = {
  id: string;
  link: string;
  title: string;
  organisation: string;
  type: OpportunityType;
  deadline: Date | null;
  locationKind: LocationKind;
  locationText: string | null;
  eligibilityText: string | null;
  eligibleYears: number[];
  stipendText: string | null;
  descriptionMd: string;
  tags: string[];
};

/** The poster or a moderator; null for anyone else (the page shows "not for you"). */
export async function getEditableOpportunity(
  viewer: Viewer,
  id: string,
): Promise<EditableOpportunity | null> {
  const [o] = await db.select().from(opportunities).where(eq(opportunities.id, id)).limit(1);
  if (!o || !isOpportunityVisible(viewer, o) || !canEditOpportunity(viewer, o)) return null;
  return {
    id: o.id,
    link: o.link,
    title: o.title,
    organisation: o.organisation,
    type: o.type,
    deadline: o.deadline,
    locationKind: o.locationKind,
    locationText: o.locationText,
    eligibilityText: o.eligibilityText,
    eligibleYears: o.eligibleYears,
    stipendText: o.stipendText,
    descriptionMd: o.descriptionMd,
    tags: o.tags,
  };
}

export type DuplicateOpportunity = { id: string; title: string; organisation: string; createdAt: Date };

/**
 * Same link posted in the last 60 days (module 04). Hidden posts only count for people who can
 * see them, so the warning never reveals a moderated post.
 */
export async function findRecentDuplicateOpportunity(
  viewer: Viewer,
  link: string,
  opts: { now?: Date; excludeId?: string; q?: Queryable } = {},
): Promise<DuplicateOpportunity | null> {
  const { now = new Date(), excludeId, q = db } = opts;
  const since = new Date(now.getTime() - DUPLICATE_WINDOW_DAYS * DAY);
  const rows = await q
    .select({
      id: opportunities.id,
      title: opportunities.title,
      organisation: opportunities.organisation,
      createdAt: opportunities.createdAt,
      hiddenAt: opportunities.hiddenAt,
      postedBy: opportunities.postedBy,
    })
    .from(opportunities)
    .where(
      and(
        inArray(opportunities.link, linkVariants(link)),
        gte(opportunities.createdAt, since),
        excludeId ? ne(opportunities.id, excludeId) : undefined,
      ),
    )
    .orderBy(desc(opportunities.createdAt))
    .limit(5);
  const hit = rows.find((r) => isOpportunityVisible(viewer, r));
  return hit
    ? { id: hit.id, title: hit.title, organisation: hit.organisation, createdAt: hit.createdAt }
    : null;
}

/** Tags already in use, for the post form's suggestions. */
export async function listOpportunityTagSuggestions(_viewer: Viewer, limit = 20): Promise<string[]> {
  const rows = await db
    .select({ tag: sql<string>`min(t.tag)` })
    .from(sql`${opportunities}, unnest(${opportunities.tags}) as t(tag)`)
    .where(isNull(opportunities.hiddenAt))
    .groupBy(sql`lower(t.tag)`)
    .orderBy(sql`count(*) desc`, sql`min(t.tag)`)
    .limit(limit);
  return rows.map((r) => r.tag);
}

/* ---------------- Home helpers (contract with src/server/data/home.ts) ---------------- */

/** Saved by the viewer, deadline within the next 7 days and not passed. */
export async function getSavedClosingSoon(
  viewer: Viewer,
): Promise<{ id: string; title: string; organisation: string; deadline: Date }[]> {
  const now = new Date();
  const rows = await db
    .select({
      id: opportunities.id,
      title: opportunities.title,
      organisation: opportunities.organisation,
      deadline: opportunities.deadline,
    })
    .from(opportunitySaves)
    .innerJoin(opportunities, eq(opportunities.id, opportunitySaves.opportunityId))
    .where(
      and(
        eq(opportunitySaves.memberId, viewer.memberId),
        visibilityCond(viewer),
        gt(opportunities.deadline, now),
        lte(opportunities.deadline, new Date(now.getTime() + 7 * DAY)),
      ),
    )
    .orderBy(asc(opportunities.deadline));
  return rows.flatMap((r) =>
    r.deadline ? [{ id: r.id, title: r.title, organisation: r.organisation, deadline: r.deadline }] : [],
  );
}

/** Recently posted, still open, not hidden, not the viewer's own (Home "For you"). */
export async function getNewOpportunities(
  viewer: Viewer,
  limit: number,
): Promise<{ id: string; title: string; organisation: string; type: string; deadline: Date | null }[]> {
  const now = new Date();
  return db
    .select({
      id: opportunities.id,
      title: opportunities.title,
      organisation: opportunities.organisation,
      type: opportunities.type,
      deadline: opportunities.deadline,
    })
    .from(opportunities)
    .where(
      and(
        isNull(opportunities.hiddenAt),
        or(isNull(opportunities.postedBy), ne(opportunities.postedBy, viewer.memberId)),
        or(isNull(opportunities.deadline), gt(opportunities.deadline, now)),
        gte(opportunities.createdAt, new Date(now.getTime() - 14 * DAY)),
      ),
    )
    .orderBy(desc(opportunities.createdAt))
    .limit(limit);
}
