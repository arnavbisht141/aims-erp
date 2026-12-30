import "server-only";
import { and, asc, count, desc, eq, gt, ilike, inArray, ne, or, sql, type SQL } from "drizzle-orm";
import { isCollabOpen, skillOverlap, type CollabKind, type CollabTab } from "@/features/projects/logic";
import { assertCan, can, type Viewer } from "@/server/authz/access";
import { canEditCollabPost } from "@/server/authz/policies";
import { resolveTier, yearOfStudy } from "@/server/authz/tier";
import { db } from "@/server/db";
import {
  collabInterests,
  collabPosts,
  memberEmails,
  members,
  memberSkills,
  opportunities,
  projectMembers,
  projects,
} from "@/server/db/schema";
import { isOpportunityVisible } from "./opportunities";
import { isProjectVisible, type PersonRef } from "./projects";
import { getSettings } from "./settings";

/**
 * Collab board DAL (docs/modules/03 §2, D-020). Posts are visible to every member. Expiry is
 * computed (open = status open and expiresAt in the future), so no job has to flip anything.
 * Interested people's contact details go only to the author (or project.manage_any), and only what
 * D-030 already shows to members: email, and phone if the person opted in.
 */

export async function canViewCollabPostById(v: Viewer, postId: string): Promise<boolean> {
  if (!can(v, "people.view")) return false;
  const [p] = await db
    .select({ id: collabPosts.id })
    .from(collabPosts)
    .where(eq(collabPosts.id, postId))
    .limit(1);
  return !!p;
}

export type CollabCardData = {
  id: string;
  kind: CollabKind;
  title: string;
  body: string;
  skills: string[];
  commitment: string | null;
  author: PersonRef;
  createdAt: Date;
  expiresAt: Date;
  status: "open" | "closed";
  isOpen: boolean;
  interestCount: number;
  viewerInterested: boolean;
  /** Wanted skills the viewer has (case-insensitive). */
  matchedSkills: string[];
  project: { slug: string; title: string } | null;
  opportunity: { id: string; title: string } | null;
};

export type CollabFilters = {
  tab?: CollabTab;
  kind?: CollabKind;
  skills?: string[];
  matches?: boolean;
  q?: string;
};

const escapeLike = (s: string) => `%${s.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;

async function skillsOf(memberId: string): Promise<string[]> {
  const rows = await db
    .select({ label: memberSkills.label })
    .from(memberSkills)
    .where(eq(memberSkills.memberId, memberId));
  return rows.map((r) => r.label);
}

/** Any wanted skill (case-insensitive) in the given list. Built with bound params, never string-pasted. */
function skillsOverlapSql(skills: readonly string[]): SQL {
  const lowered = [...new Set(skills.map((s) => s.trim().toLowerCase()).filter(Boolean))];
  if (!lowered.length) return sql`false`;
  return sql`exists (select 1 from unnest(${collabPosts.skills}) as s(label) where lower(s.label) in (${sql.join(
    lowered.map((s) => sql`${s}`),
    sql`, `,
  )}))`;
}

export async function listCollabPosts(
  viewer: Viewer,
  filters: CollabFilters = {},
): Promise<CollabCardData[]> {
  assertCan(viewer, "people.view");
  const now = new Date();
  const tab = filters.tab ?? "open";
  const mySkills = await skillsOf(viewer.memberId);
  const conds: SQL[] = [];
  if (tab === "open") conds.push(eq(collabPosts.status, "open"), gt(collabPosts.expiresAt, now));
  if (tab === "yours") conds.push(eq(collabPosts.authorId, viewer.memberId));
  if (tab === "interested") {
    conds.push(
      sql`exists (select 1 from ${collabInterests} where ${collabInterests.postId} = ${collabPosts.id} and ${collabInterests.memberId} = ${viewer.memberId})`,
    );
  }
  if (filters.kind) conds.push(eq(collabPosts.kind, filters.kind));
  if (filters.skills?.length) conds.push(skillsOverlapSql(filters.skills));
  if (filters.matches) conds.push(skillsOverlapSql(mySkills), ne(collabPosts.authorId, viewer.memberId));
  const q = filters.q?.trim();
  if (q) {
    const like = escapeLike(q);
    conds.push(
      or(
        ilike(collabPosts.title, like),
        ilike(collabPosts.body, like),
        sql`exists (select 1 from unnest(${collabPosts.skills}) as s(label) where s.label ilike ${like})`,
      )!,
    );
  }
  const rows = await db
    .select({
      id: collabPosts.id,
      kind: collabPosts.kind,
      title: collabPosts.title,
      body: collabPosts.body,
      skills: collabPosts.skills,
      commitment: collabPosts.commitment,
      createdAt: collabPosts.createdAt,
      expiresAt: collabPosts.expiresAt,
      status: collabPosts.status,
      projectId: collabPosts.projectId,
      opportunityId: collabPosts.opportunityId,
      authorId: members.id,
      authorName: members.name,
      authorAvatar: members.avatarUrl,
    })
    .from(collabPosts)
    .innerJoin(members, eq(members.id, collabPosts.authorId))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(collabPosts.createdAt))
    .limit(200);
  const cards = await hydrate(viewer, rows, mySkills, now);
  if (filters.matches)
    cards.sort(
      (a, b) =>
        b.matchedSkills.length - a.matchedSkills.length || b.createdAt.getTime() - a.createdAt.getTime(),
    );
  return cards;
}

type PostRow = {
  id: string;
  kind: CollabKind;
  title: string;
  body: string;
  skills: string[];
  commitment: string | null;
  createdAt: Date;
  expiresAt: Date;
  status: "open" | "closed";
  projectId: string | null;
  opportunityId: string | null;
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
};

async function hydrate(
  viewer: Viewer,
  rows: PostRow[],
  mySkills: string[],
  now: Date,
): Promise<CollabCardData[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const projectIds = [...new Set(rows.map((r) => r.projectId).filter((x): x is string => !!x))];
  const oppIds = [...new Set(rows.map((r) => r.opportunityId).filter((x): x is string => !!x))];
  const [counts, mine, linkedProjects, linkedOpps] = await Promise.all([
    db
      .select({ postId: collabInterests.postId, n: count() })
      .from(collabInterests)
      .where(inArray(collabInterests.postId, ids))
      .groupBy(collabInterests.postId),
    db
      .select({ postId: collabInterests.postId })
      .from(collabInterests)
      .where(and(inArray(collabInterests.postId, ids), eq(collabInterests.memberId, viewer.memberId))),
    projectIds.length
      ? db
          .select({
            id: projects.id,
            slug: projects.slug,
            title: projects.title,
            status: projects.status,
            proposedBy: projects.proposedBy,
          })
          .from(projects)
          .where(inArray(projects.id, projectIds))
      : Promise.resolve([]),
    oppIds.length
      ? db
          .select({
            id: opportunities.id,
            title: opportunities.title,
            hiddenAt: opportunities.hiddenAt,
            postedBy: opportunities.postedBy,
          })
          .from(opportunities)
          .where(inArray(opportunities.id, oppIds))
      : Promise.resolve([]),
  ]);
  const countBy = new Map(counts.map((c) => [c.postId, c.n]));
  const mineSet = new Set(mine.map((m) => m.postId));
  const projectBy = new Map(
    linkedProjects
      .filter((p) => isProjectVisible(viewer, p))
      .map((p) => [p.id, { slug: p.slug, title: p.title }]),
  );
  const oppBy = new Map(
    linkedOpps
      .filter((o) => isOpportunityVisible(viewer, o))
      .map((o) => [o.id, { id: o.id, title: o.title }]),
  );
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    title: r.title,
    body: r.body,
    skills: r.skills,
    commitment: r.commitment,
    author: { id: r.authorId, name: r.authorName, avatarUrl: r.authorAvatar },
    createdAt: r.createdAt,
    expiresAt: r.expiresAt,
    status: r.status,
    isOpen: isCollabOpen(r, now),
    interestCount: countBy.get(r.id) ?? 0,
    viewerInterested: mineSet.has(r.id),
    matchedSkills: r.authorId === viewer.memberId ? [] : skillOverlap(r.skills, mySkills),
    project: r.projectId ? (projectBy.get(r.projectId) ?? null) : null,
    opportunity: r.opportunityId ? (oppBy.get(r.opportunityId) ?? null) : null,
  }));
}

export type InterestedPerson = PersonRef & {
  note: string | null;
  createdAt: Date;
  skills: string[];
  email: string | null;
  /** Only when the person opted in to showing it (D-030). */
  phone: string | null;
};

export type CollabDetail = CollabCardData & {
  projectId: string | null;
  opportunityId: string | null;
  viewerNote: string | null;
  canEdit: boolean;
  isAuthor: boolean;
  /** The author's view: who's interested, with contact links. Empty for everyone else. */
  interested: InterestedPerson[];
};

export async function getCollabPost(viewer: Viewer, postId: string): Promise<CollabDetail | null> {
  assertCan(viewer, "people.view");
  const now = new Date();
  const [row] = await db
    .select({
      id: collabPosts.id,
      kind: collabPosts.kind,
      title: collabPosts.title,
      body: collabPosts.body,
      skills: collabPosts.skills,
      commitment: collabPosts.commitment,
      createdAt: collabPosts.createdAt,
      expiresAt: collabPosts.expiresAt,
      status: collabPosts.status,
      projectId: collabPosts.projectId,
      opportunityId: collabPosts.opportunityId,
      authorId: members.id,
      authorName: members.name,
      authorAvatar: members.avatarUrl,
    })
    .from(collabPosts)
    .innerJoin(members, eq(members.id, collabPosts.authorId))
    .where(eq(collabPosts.id, postId))
    .limit(1);
  if (!row) return null;
  const mySkills = await skillsOf(viewer.memberId);
  const [card] = await hydrate(viewer, [row], mySkills, now);
  if (!card) return null;
  const canEdit = canEditCollabPost(viewer, { authorId: row.authorId });

  const [own] = await db
    .select({ note: collabInterests.note })
    .from(collabInterests)
    .where(and(eq(collabInterests.postId, postId), eq(collabInterests.memberId, viewer.memberId)))
    .limit(1);

  let interested: InterestedPerson[] = [];
  if (canEdit) {
    const people = await db
      .select({
        id: members.id,
        name: members.name,
        avatarUrl: members.avatarUrl,
        phone: members.phone,
        phoneVisible: members.phoneVisible,
        note: collabInterests.note,
        createdAt: collabInterests.createdAt,
      })
      .from(collabInterests)
      .innerJoin(members, eq(members.id, collabInterests.memberId))
      .where(and(eq(collabInterests.postId, postId), ne(members.status, "inactive")))
      .orderBy(asc(collabInterests.createdAt));
    const ids = people.map((p) => p.id);
    const [emails, skills] = ids.length
      ? await Promise.all([
          db
            .select({ memberId: memberEmails.memberId, email: memberEmails.email })
            .from(memberEmails)
            .where(and(inArray(memberEmails.memberId, ids), eq(memberEmails.isPrimary, true))),
          db
            .select({ memberId: memberSkills.memberId, label: memberSkills.label })
            .from(memberSkills)
            .where(inArray(memberSkills.memberId, ids)),
        ])
      : [[], []];
    interested = people.map((p) => ({
      id: p.id,
      name: p.name,
      avatarUrl: p.avatarUrl,
      note: p.note,
      createdAt: p.createdAt,
      skills: skills.filter((s) => s.memberId === p.id).map((s) => s.label),
      email: emails.find((e) => e.memberId === p.id)?.email ?? null,
      phone: p.phoneVisible ? p.phone : null,
    }));
  }

  return {
    ...card,
    projectId: row.projectId,
    opportunityId: row.opportunityId,
    viewerNote: own?.note ?? null,
    canEdit,
    isAuthor: row.authorId === viewer.memberId,
    interested,
  };
}

export type FitPerson = PersonRef & { honorable: boolean; yearOfStudy: number | null; overlap: string[] };

/**
 * "People who might fit" (no AI): active members who opted in to collaborating (openToCollab) and
 * whose skills overlap the post's wanted skills, ranked by overlap count. Never the author.
 */
export async function getPeopleWhoMightFit(viewer: Viewer, postId: string, limit = 8): Promise<FitPerson[]> {
  assertCan(viewer, "people.view");
  const [post] = await db
    .select({ skills: collabPosts.skills, authorId: collabPosts.authorId })
    .from(collabPosts)
    .where(eq(collabPosts.id, postId))
    .limit(1);
  if (!post) return [];
  const wanted = [...new Set(post.skills.map((s) => s.trim().toLowerCase()).filter(Boolean))];
  if (!wanted.length) return [];
  const rows = await db
    .select({
      id: members.id,
      name: members.name,
      avatarUrl: members.avatarUrl,
      gradYear: members.gradYear,
      tierOverride: members.tierOverride,
      tierOverrideUntil: members.tierOverrideUntil,
      label: memberSkills.label,
    })
    .from(memberSkills)
    .innerJoin(members, eq(members.id, memberSkills.memberId))
    .where(
      and(
        eq(members.status, "active"),
        eq(members.openToCollab, true),
        ne(members.id, post.authorId),
        inArray(sql<string>`lower(${memberSkills.label})`, wanted),
      ),
    );
  const { rollover } = await getSettings();
  const now = new Date();
  const byMember = new Map<string, FitPerson>();
  for (const r of rows) {
    const existing = byMember.get(r.id);
    if (existing) existing.overlap.push(r.label);
    else
      byMember.set(r.id, {
        id: r.id,
        name: r.name,
        avatarUrl: r.avatarUrl,
        honorable: resolveTier(r, now, rollover) === "honorable",
        yearOfStudy: yearOfStudy(r.gradYear, now, rollover),
        overlap: [r.label],
      });
  }
  return [...byMember.values()]
    .sort((a, b) => b.overlap.length - a.overlap.length || a.name.localeCompare(b.name))
    .slice(0, limit);
}

/** Home "For you": open posts by others whose wanted skills overlap the viewer's, best match first. */
export async function getCollabMatchesForHome(
  viewer: Viewer,
  limit: number,
): Promise<{ id: string; title: string; kind: string; authorName: string; skills: string[] }[]> {
  if (!can(viewer, "people.view")) return [];
  const mySkills = await skillsOf(viewer.memberId);
  if (!mySkills.length) return [];
  const now = new Date();
  const rows = await db
    .select({
      id: collabPosts.id,
      title: collabPosts.title,
      kind: collabPosts.kind,
      skills: collabPosts.skills,
      createdAt: collabPosts.createdAt,
      authorName: members.name,
    })
    .from(collabPosts)
    .innerJoin(members, eq(members.id, collabPosts.authorId))
    .where(
      and(
        eq(collabPosts.status, "open"),
        gt(collabPosts.expiresAt, now),
        ne(collabPosts.authorId, viewer.memberId),
        skillsOverlapSql(mySkills),
        sql`not exists (select 1 from ${collabInterests} where ${collabInterests.postId} = ${collabPosts.id} and ${collabInterests.memberId} = ${viewer.memberId})`,
      ),
    )
    .orderBy(desc(collabPosts.createdAt))
    .limit(100);
  return rows
    .map((r) => ({ ...r, score: skillOverlap(r.skills, mySkills).length }))
    .sort((a, b) => b.score - a.score || b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, Math.max(0, limit))
    .map(({ id, title, kind, authorName, skills }) => ({ id, title, kind, authorName, skills }));
}

export type EditableCollabPost = {
  id: string;
  kind: CollabKind;
  title: string;
  body: string;
  skills: string[];
  commitment: string | null;
  projectId: string | null;
  opportunityId: string | null;
  opportunityTitle: string | null;
};

export async function getEditableCollabPost(
  viewer: Viewer,
  postId: string,
): Promise<EditableCollabPost | null> {
  const [p] = await db.select().from(collabPosts).where(eq(collabPosts.id, postId)).limit(1);
  if (!p || !canEditCollabPost(viewer, p)) return null;
  let opportunityTitle: string | null = null;
  if (p.opportunityId) {
    const [o] = await db
      .select({
        title: opportunities.title,
        hiddenAt: opportunities.hiddenAt,
        postedBy: opportunities.postedBy,
      })
      .from(opportunities)
      .where(eq(opportunities.id, p.opportunityId))
      .limit(1);
    opportunityTitle = o && isOpportunityVisible(viewer, o) ? o.title : null;
  }
  return {
    id: p.id,
    kind: p.kind,
    title: p.title,
    body: p.body,
    skills: p.skills,
    commitment: p.commitment,
    projectId: p.projectId,
    opportunityId: p.opportunityId,
    opportunityTitle,
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Prefill for /collab/new (e.g. "Find teammates" on a hackathon links here with
 * ?opportunity=<id>&kind=hackathon_team&title=…). Only resolves things the viewer can see; a project
 * can be linked only by someone on its team.
 */
export async function getCollabPrefill(
  viewer: Viewer,
  input: { opportunity?: string; project?: string },
): Promise<{
  opportunity: { id: string; title: string } | null;
  project: { id: string; title: string } | null;
}> {
  let opportunity: { id: string; title: string } | null = null;
  if (input.opportunity && UUID_RE.test(input.opportunity)) {
    const [o] = await db
      .select({
        id: opportunities.id,
        title: opportunities.title,
        hiddenAt: opportunities.hiddenAt,
        postedBy: opportunities.postedBy,
      })
      .from(opportunities)
      .where(eq(opportunities.id, input.opportunity))
      .limit(1);
    if (o && isOpportunityVisible(viewer, o)) opportunity = { id: o.id, title: o.title };
  }
  let project: { id: string; title: string } | null = null;
  if (input.project) {
    const [p] = await db
      .select({
        id: projects.id,
        title: projects.title,
        status: projects.status,
        proposedBy: projects.proposedBy,
      })
      .from(projects)
      .where(UUID_RE.test(input.project) ? eq(projects.id, input.project) : eq(projects.slug, input.project))
      .limit(1);
    if (p && isProjectVisible(viewer, p)) {
      const [onTeam] = await db
        .select({ id: projectMembers.id })
        .from(projectMembers)
        .where(
          and(
            eq(projectMembers.projectId, p.id),
            eq(projectMembers.memberId, viewer.memberId),
            sql`${projectMembers.leftAt} is null`,
          ),
        )
        .limit(1);
      if (onTeam) project = { id: p.id, title: p.title };
    }
  }
  return { opportunity, project };
}

/** Prefill for "Turn into a project proposal" (/projects/new?fromCollab=<id>). */
export async function getProposalPrefillFromCollab(
  viewer: Viewer,
  postId: string,
): Promise<{
  fromCollabId: string;
  title: string;
  descriptionMd: string;
  tags: string[];
  roles: { title: string; skills: string[]; slots: number }[];
} | null> {
  if (!UUID_RE.test(postId) || !can(viewer, "project.propose")) return null;
  const [p] = await db.select().from(collabPosts).where(eq(collabPosts.id, postId)).limit(1);
  if (!p) return null;
  return {
    fromCollabId: p.id,
    title: p.title.slice(0, 80),
    descriptionMd: [p.body, p.commitment ? `Commitment: ${p.commitment}` : ""].filter(Boolean).join("\n\n"),
    tags: p.skills.slice(0, 10),
    roles: p.skills.length ? [{ title: "Teammate", skills: p.skills.slice(0, 8), slots: 1 }] : [],
  };
}
