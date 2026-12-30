import "server-only";
import { and, asc, count, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import {
  isStale,
  skillOverlap,
  teamView,
  type ProjectKind,
  type ProjectLinkKind,
  type ProjectStatus,
  type ProjectTab,
  type TeamRole,
} from "@/features/projects/logic";
import { assertCan, can, type Viewer } from "@/server/authz/access";
import { canManageProject, canPostProjectUpdate } from "@/server/authz/policies";
import { resolveTier } from "@/server/authz/tier";
import { db } from "@/server/db";
import {
  joinRequests,
  members,
  memberSkills,
  projectLinks,
  projectMembers,
  projectMilestones,
  projectRoles,
  projects,
  projectTags,
  projectUpdates,
} from "@/server/db/schema";
import { getSettings } from "./settings";

/**
 * Projects DAL (docs/modules/03). Visibility (docs/03 §5.6): proposed/rejected projects are visible
 * to the proposer, project.view_proposals holders and the tech admin; everything else to everyone.
 * Join requests are visible to the requester, the project's leads and council (project.manage_any).
 * Nothing here returns email, roll number or phone: project and showcase pages never show them.
 */
export function isProjectVisible(v: Viewer, p: { status: string; proposedBy: string | null }): boolean {
  if (p.status !== "proposed" && p.status !== "rejected") return can(v, "project.view");
  return p.proposedBy === v.memberId || can(v, "project.view_proposals");
}

export async function canViewProjectById(v: Viewer, projectId: string): Promise<boolean> {
  const [p] = await db
    .select({ status: projects.status, proposedBy: projects.proposedBy })
    .from(projects)
    .where(eq(projects.id, projectId))
    .limit(1);
  return !!p && isProjectVisible(v, p);
}

export async function canViewProjectBySlug(v: Viewer, slug: string): Promise<boolean> {
  const [p] = await db
    .select({ status: projects.status, proposedBy: projects.proposedBy })
    .from(projects)
    .where(eq(projects.slug, slug))
    .limit(1);
  return !!p && isProjectVisible(v, p);
}

export async function canViewProjectUpdateById(v: Viewer, updateId: string): Promise<boolean> {
  const [u] = await db
    .select({ status: projects.status, proposedBy: projects.proposedBy })
    .from(projectUpdates)
    .innerJoin(projects, eq(projects.id, projectUpdates.projectId))
    .where(eq(projectUpdates.id, updateId))
    .limit(1);
  return !!u && isProjectVisible(v, u);
}

const APPROVED_STATUSES = ["active", "paused", "completed", "archived"] as const;
const PROPOSAL_STATUSES = ["proposed", "rejected"] as const;

/** The same rule as isProjectVisible, as SQL, so lists never fetch what the viewer can't see. */
function visibleSql(v: Viewer): SQL {
  const parts: SQL[] = [];
  if (can(v, "project.view")) parts.push(inArray(projects.status, [...APPROVED_STATUSES]));
  if (can(v, "project.view_proposals")) parts.push(inArray(projects.status, [...PROPOSAL_STATUSES]));
  else
    parts.push(and(inArray(projects.status, [...PROPOSAL_STATUSES]), eq(projects.proposedBy, v.memberId))!);
  return or(...parts)!;
}

const escapeLike = (s: string) => `%${s.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;

export type PersonRef = { id: string; name: string; avatarUrl: string | null };
export type TeamMember = PersonRef & {
  honorable: boolean;
  role: TeamRole;
  roleTitle: string | null;
  joinedAt: Date;
};
export type OpenRole = {
  id: string;
  title: string;
  skills: string[];
  slots: number;
  status: "open" | "filled" | "closed";
};

export type ProjectCardData = {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  kind: ProjectKind;
  status: ProjectStatus;
  coverUrl: string | null;
  tags: string[];
  team: TeamMember[];
  openRoles: OpenRole[];
  proposer: PersonRef | null;
  createdAt: Date;
  updatedAt: Date;
  completedAt: Date | null;
  /** "lead" / "member" / "mentor" when the viewer is on the team. */
  myRole: TeamRole | null;
};

export type ProjectFilters = { tab?: ProjectTab; q?: string; kind?: ProjectKind; tag?: string };

const cardColumns = {
  id: projects.id,
  slug: projects.slug,
  title: projects.title,
  tagline: projects.tagline,
  kind: projects.kind,
  status: projects.status,
  coverUrl: projects.coverUrl,
  proposedBy: projects.proposedBy,
  createdAt: projects.createdAt,
  updatedAt: projects.updatedAt,
  completedAt: projects.completedAt,
};

const onTeamSql = (memberId: string) =>
  sql`exists (select 1 from ${projectMembers} where ${projectMembers.projectId} = ${projects.id} and ${projectMembers.memberId} = ${memberId} and ${projectMembers.leftAt} is null)`;

const hasOpenRoleSql = sql`exists (select 1 from ${projectRoles} where ${projectRoles.projectId} = ${projects.id} and ${projectRoles.status} = 'open' and ${projectRoles.slots} > 0)`;

export async function listProjects(viewer: Viewer, filters: ProjectFilters = {}): Promise<ProjectCardData[]> {
  assertCan(viewer, "project.view");
  const tab = filters.tab ?? "active";
  const conds: SQL[] = [visibleSql(viewer)];
  let order: SQL[] = [desc(projects.updatedAt)];
  switch (tab) {
    case "active":
      conds.push(inArray(projects.status, ["active", "paused"]));
      break;
    case "roles":
      conds.push(eq(projects.status, "active"), hasOpenRoleSql);
      break;
    case "showcase":
      conds.push(eq(projects.status, "completed"));
      order = [desc(projects.completedAt), desc(projects.updatedAt)];
      break;
    case "proposals":
      // The review queue, oldest first so nothing waits forever.
      conds.push(eq(projects.status, "proposed"));
      order = [asc(projects.createdAt)];
      break;
    case "yours":
      conds.push(or(eq(projects.proposedBy, viewer.memberId), onTeamSql(viewer.memberId))!);
      break;
  }
  const q = filters.q?.trim();
  if (q) {
    const like = escapeLike(q);
    conds.push(
      or(
        ilike(projects.title, like),
        ilike(projects.tagline, like),
        sql`exists (select 1 from ${projectTags} where ${projectTags.projectId} = ${projects.id} and ${projectTags.label} ilike ${like})`,
      )!,
    );
  }
  if (filters.kind) conds.push(eq(projects.kind, filters.kind));
  if (filters.tag) {
    conds.push(
      sql`exists (select 1 from ${projectTags} where ${projectTags.projectId} = ${projects.id} and lower(${projectTags.label}) = ${filters.tag.toLowerCase()})`,
    );
  }

  const rows = await db
    .select(cardColumns)
    .from(projects)
    .where(and(...conds))
    .orderBy(...order)
    .limit(200);
  // Belt and braces: the SQL above already applies the visibility rule.
  const visible = rows.filter((r) => isProjectVisible(viewer, r));
  return hydrateCards(viewer, visible);
}

type CardRow = {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  kind: ProjectKind;
  status: ProjectStatus;
  coverUrl: string | null;
  proposedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
  completedAt: Date | null;
};

async function hydrateCards(viewer: Viewer, rows: CardRow[]): Promise<ProjectCardData[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const [tags, teams, roles, proposers] = await Promise.all([
    loadTags(ids),
    loadTeams(ids),
    loadRoles(ids, { openOnly: true }),
    loadPeople(rows.map((r) => r.proposedBy).filter((x): x is string => !!x)),
  ]);
  return rows.map((r) => {
    const team = teams.get(r.id) ?? [];
    return {
      ...r,
      tags: tags.get(r.id) ?? [],
      team,
      openRoles: roles.get(r.id) ?? [],
      proposer: r.proposedBy ? (proposers.get(r.proposedBy) ?? null) : null,
      myRole: team.find((m) => m.id === viewer.memberId)?.role ?? null,
    };
  });
}

async function loadTags(ids: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!ids.length) return out;
  const rows = await db
    .select()
    .from(projectTags)
    .where(inArray(projectTags.projectId, ids))
    .orderBy(asc(projectTags.label));
  for (const r of rows) out.set(r.projectId, [...(out.get(r.projectId) ?? []), r.label]);
  return out;
}

const ROLE_ORDER: Record<TeamRole, number> = { lead: 0, member: 1, mentor: 2 };

async function loadTeams(ids: string[]): Promise<Map<string, TeamMember[]>> {
  const out = new Map<string, TeamMember[]>();
  if (!ids.length) return out;
  const { rollover } = await getSettings();
  const now = new Date();
  const rows = await db
    .select({
      projectId: projectMembers.projectId,
      id: members.id,
      name: members.name,
      avatarUrl: members.avatarUrl,
      gradYear: members.gradYear,
      tierOverride: members.tierOverride,
      tierOverrideUntil: members.tierOverrideUntil,
      role: projectMembers.role,
      roleTitle: projectMembers.roleTitle,
      joinedAt: projectMembers.joinedAt,
    })
    .from(projectMembers)
    .innerJoin(members, eq(members.id, projectMembers.memberId))
    .where(and(inArray(projectMembers.projectId, ids), isNull(projectMembers.leftAt)))
    .orderBy(asc(projectMembers.joinedAt), asc(members.name));
  for (const r of rows) {
    const m: TeamMember = {
      id: r.id,
      name: r.name,
      avatarUrl: r.avatarUrl,
      honorable: resolveTier(r, now, rollover) === "honorable",
      role: r.role,
      roleTitle: r.roleTitle,
      joinedAt: r.joinedAt,
    };
    out.set(r.projectId, [...(out.get(r.projectId) ?? []), m]);
  }
  for (const list of out.values()) list.sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role]);
  return out;
}

async function loadRoles(ids: string[], opts: { openOnly: boolean }): Promise<Map<string, OpenRole[]>> {
  const out = new Map<string, OpenRole[]>();
  if (!ids.length) return out;
  const conds = [inArray(projectRoles.projectId, ids)];
  if (opts.openOnly) conds.push(eq(projectRoles.status, "open"));
  const rows = await db
    .select({
      projectId: projectRoles.projectId,
      id: projectRoles.id,
      title: projectRoles.title,
      skills: projectRoles.skills,
      slots: projectRoles.slots,
      status: projectRoles.status,
    })
    .from(projectRoles)
    .where(and(...conds))
    .orderBy(asc(projectRoles.createdAt), asc(projectRoles.title));
  for (const { projectId, ...role } of rows) {
    if (opts.openOnly && role.slots <= 0) continue;
    out.set(projectId, [...(out.get(projectId) ?? []), role]);
  }
  return out;
}

async function loadPeople(ids: string[]): Promise<Map<string, PersonRef>> {
  const out = new Map<string, PersonRef>();
  const unique = [...new Set(ids)];
  if (!unique.length) return out;
  const rows = await db
    .select({ id: members.id, name: members.name, avatarUrl: members.avatarUrl })
    .from(members)
    .where(inArray(members.id, unique));
  for (const r of rows) out.set(r.id, r);
  return out;
}

/** Counts for the tab bar: pending proposals only for reviewers, your projects for everyone. */
export async function getProjectTabCounts(
  viewer: Viewer,
): Promise<{ proposals: number | null; yours: number }> {
  const [yours] = await db
    .select({ n: count() })
    .from(projects)
    .where(and(visibleSql(viewer), or(eq(projects.proposedBy, viewer.memberId), onTeamSql(viewer.memberId))));
  if (!can(viewer, "project.view_proposals")) return { proposals: null, yours: yours?.n ?? 0 };
  const [pending] = await db.select({ n: count() }).from(projects).where(eq(projects.status, "proposed"));
  return { proposals: pending?.n ?? 0, yours: yours?.n ?? 0 };
}

export type ProjectDetail = {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  descriptionMd: string;
  kind: ProjectKind;
  status: ProjectStatus;
  coverUrl: string | null;
  showcaseSummary: string | null;
  outcome: string | null;
  isPublic: boolean;
  rejectionReason: string | null;
  proposer: PersonRef | null;
  approvedAt: Date | null;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  lastActivityAt: Date;
  stale: boolean;
  tags: string[];
  links: { id: string; kind: ProjectLinkKind; url: string; label: string | null }[];
  team: TeamMember[];
  roles: OpenRole[];
  milestones: { id: string; title: string; dueDate: string | null; doneAt: Date | null }[];
  updates: { id: string; bodyMd: string; createdAt: Date; author: PersonRef | null; canDelete: boolean }[];
  /** Pending requests: only for people who can decide them (leads, council). Empty for everyone else. */
  joinRequests: {
    id: string;
    member: PersonRef & { skills: string[] };
    roleId: string | null;
    roleTitle: string | null;
    message: string | null;
    createdAt: Date;
  }[];
  /** The viewer's own pending request, if any. */
  myRequest: { id: string; roleId: string | null; roleTitle: string | null } | null;
  viewer: {
    myRole: TeamRole | null;
    canManage: boolean;
    canPostUpdate: boolean;
    canMentor: boolean;
    canRequestJoin: boolean;
    canApprove: boolean;
    canPublishPublic: boolean;
    /** Leads must hand over before leaving (docs/modules/03 §1). */
    mustHandOverToLeave: boolean;
    /** The viewer's own skills, to highlight matching open roles. */
    skills: string[];
  };
};

const LINK_KINDS: readonly string[] = ["repo", "demo", "paper", "design", "docs", "other"];

/** Open milestones first (by due date, undated last), then done ones. */
function sortMilestones<T extends { dueDate: string | null; doneAt: Date | null; createdAt: Date }>(
  rows: T[],
): T[] {
  return [...rows].sort((a, b) => {
    if (!!a.doneAt !== !!b.doneAt) return a.doneAt ? 1 : -1;
    if (a.dueDate !== b.dueDate) {
      if (!a.dueDate) return 1;
      if (!b.dueDate) return -1;
      return a.dueDate < b.dueDate ? -1 : 1;
    }
    return a.createdAt.getTime() - b.createdAt.getTime();
  });
}

export async function getProject(viewer: Viewer, slug: string): Promise<ProjectDetail | null> {
  const [p] = await db.select().from(projects).where(eq(projects.slug, slug)).limit(1);
  if (!p || !isProjectVisible(viewer, p)) return null;
  const now = new Date();

  const [tags, teams, allRoles, links, milestones, updates, people] = await Promise.all([
    loadTags([p.id]),
    loadTeams([p.id]),
    loadRoles([p.id], { openOnly: false }),
    db
      .select()
      .from(projectLinks)
      .where(eq(projectLinks.projectId, p.id))
      .orderBy(asc(projectLinks.createdAt), asc(projectLinks.url)),
    db
      .select({
        id: projectMilestones.id,
        title: projectMilestones.title,
        dueDate: projectMilestones.dueDate,
        doneAt: projectMilestones.doneAt,
        createdAt: projectMilestones.createdAt,
      })
      .from(projectMilestones)
      .where(eq(projectMilestones.projectId, p.id)),
    db
      .select({
        id: projectUpdates.id,
        bodyMd: projectUpdates.bodyMd,
        createdAt: projectUpdates.createdAt,
        authorId: projectUpdates.authorId,
      })
      .from(projectUpdates)
      .where(eq(projectUpdates.projectId, p.id))
      .orderBy(desc(projectUpdates.createdAt))
      .limit(50),
    loadPeople([p.proposedBy].filter((x): x is string => !!x)),
  ]);
  const team = teams.get(p.id) ?? [];
  const tv = teamView(team);
  const myRole = team.find((m) => m.id === viewer.memberId)?.role ?? null;
  const canManage = canManageProject(viewer, tv);
  const isApproved = p.status === "active" || p.status === "paused";

  const [authors, viewerSkills] = await Promise.all([
    loadPeople(updates.map((u) => u.authorId).filter((x): x is string => !!x)),
    db
      .select({ label: memberSkills.label })
      .from(memberSkills)
      .where(eq(memberSkills.memberId, viewer.memberId)),
  ]);

  // Join requests: the requester sees their own; leads and council see everyone's (03 §5.6).
  const pending = await db
    .select({
      id: joinRequests.id,
      memberId: joinRequests.memberId,
      roleId: joinRequests.projectRoleId,
      message: joinRequests.message,
      createdAt: joinRequests.createdAt,
    })
    .from(joinRequests)
    .where(
      and(
        eq(joinRequests.projectId, p.id),
        eq(joinRequests.status, "pending"),
        canManage ? undefined : eq(joinRequests.memberId, viewer.memberId),
      ),
    )
    .orderBy(asc(joinRequests.createdAt));
  const roles = allRoles.get(p.id) ?? [];
  const roleTitle = (id: string | null) => (id ? (roles.find((r) => r.id === id)?.title ?? null) : null);

  let requestRows: ProjectDetail["joinRequests"] = [];
  if (canManage && pending.length) {
    const ids = pending.map((r) => r.memberId);
    const [requesters, skills] = await Promise.all([
      loadPeople(ids),
      db
        .select({ memberId: memberSkills.memberId, label: memberSkills.label })
        .from(memberSkills)
        .where(inArray(memberSkills.memberId, ids)),
    ]);
    requestRows = pending.flatMap((r) => {
      const person = requesters.get(r.memberId);
      if (!person) return [];
      return [
        {
          id: r.id,
          member: { ...person, skills: skills.filter((s) => s.memberId === r.memberId).map((s) => s.label) },
          roleId: r.roleId,
          roleTitle: roleTitle(r.roleId),
          message: r.message,
          createdAt: r.createdAt,
        },
      ];
    });
  }
  const mine = pending.find((r) => r.memberId === viewer.memberId);

  const latestUpdate = updates[0]?.createdAt;
  const latestDone = milestones.reduce<Date | null>(
    (acc, m) => (m.doneAt && (!acc || m.doneAt > acc) ? m.doneAt : acc),
    null,
  );
  const lastActivityAt = [p.updatedAt, latestUpdate, latestDone]
    .filter((d): d is Date => !!d)
    .reduce((a, b) => (b > a ? b : a));

  const leadCount = tv.leadIds.length;
  return {
    id: p.id,
    slug: p.slug,
    title: p.title,
    tagline: p.tagline,
    descriptionMd: p.descriptionMd,
    kind: p.kind,
    status: p.status,
    coverUrl: p.coverUrl,
    showcaseSummary: p.showcaseSummary,
    outcome: p.outcome,
    isPublic: p.isPublic,
    rejectionReason: p.status === "rejected" ? p.rejectionReason : null,
    proposer: p.proposedBy ? (people.get(p.proposedBy) ?? null) : null,
    approvedAt: p.approvedAt,
    startedAt: p.startedAt,
    completedAt: p.completedAt,
    createdAt: p.createdAt,
    lastActivityAt,
    stale: isStale(lastActivityAt, now, p.status),
    tags: tags.get(p.id) ?? [],
    links: links.map((l) => ({
      id: l.id,
      kind: (LINK_KINDS.includes(l.kind) ? l.kind : "other") as ProjectLinkKind,
      url: l.url,
      label: l.label,
    })),
    team,
    // Everyone sees open roles; managers also see filled and closed ones so they can reopen them.
    roles: canManage ? roles : roles.filter((r) => r.status === "open" && r.slots > 0),
    milestones: sortMilestones(milestones).map(({ id, title, dueDate, doneAt }) => ({
      id,
      title,
      dueDate,
      doneAt,
    })),
    updates: updates.map((u) => ({
      id: u.id,
      bodyMd: u.bodyMd,
      createdAt: u.createdAt,
      author: u.authorId ? (authors.get(u.authorId) ?? null) : null,
      canDelete: u.authorId === viewer.memberId || canManage,
    })),
    joinRequests: requestRows,
    myRequest: mine ? { id: mine.id, roleId: mine.roleId, roleTitle: roleTitle(mine.roleId) } : null,
    viewer: {
      myRole,
      canManage,
      canPostUpdate: canPostProjectUpdate(viewer, tv) && p.status !== "proposed" && p.status !== "rejected",
      canMentor: can(viewer, "project.mentor") && !myRole && isApproved,
      canRequestJoin: can(viewer, "project.request_join") && !myRole && p.status === "active",
      canApprove: can(viewer, "project.approve") && p.status === "proposed",
      canPublishPublic: can(viewer, "showcase.publish_public") && p.status === "completed",
      mustHandOverToLeave: myRole === "lead" && leadCount <= 1,
      skills: viewerSkills.map((s) => s.label),
    },
  };
}

export type EditableProject = {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  descriptionMd: string;
  kind: ProjectKind;
  status: ProjectStatus;
  tags: string[];
  links: { kind: ProjectLinkKind; url: string; label: string | null }[];
  team: TeamMember[];
};

/** Only for people who can manage the project; null otherwise (the page shows "not for you"). */
export async function getEditableProject(viewer: Viewer, slug: string): Promise<EditableProject | null> {
  const [p] = await db.select().from(projects).where(eq(projects.slug, slug)).limit(1);
  if (!p || !isProjectVisible(viewer, p)) return null;
  const [tags, teams, links] = await Promise.all([
    loadTags([p.id]),
    loadTeams([p.id]),
    db
      .select()
      .from(projectLinks)
      .where(eq(projectLinks.projectId, p.id))
      .orderBy(asc(projectLinks.createdAt), asc(projectLinks.url)),
  ]);
  const team = teams.get(p.id) ?? [];
  // Proposers can polish a pending proposal; otherwise leads and project.manage_any.
  const proposerEditing = p.status === "proposed" && p.proposedBy === viewer.memberId;
  if (!proposerEditing && !canManageProject(viewer, teamView(team))) return null;
  return {
    id: p.id,
    slug: p.slug,
    title: p.title,
    tagline: p.tagline,
    descriptionMd: p.descriptionMd,
    kind: p.kind,
    status: p.status,
    tags: tags.get(p.id) ?? [],
    links: links.map((l) => ({
      kind: (LINK_KINDS.includes(l.kind) ? l.kind : "other") as ProjectLinkKind,
      url: l.url,
      label: l.label,
    })),
    team,
  };
}

/** Most used project tags, for filter chips and form suggestions. */
export async function listPopularProjectTags(viewer: Viewer, limit = 20): Promise<string[]> {
  if (!can(viewer, "project.view")) return [];
  const rows = await db
    .select({ label: projectTags.label, n: count() })
    .from(projectTags)
    .innerJoin(projects, eq(projects.id, projectTags.projectId))
    .where(inArray(projects.status, [...APPROVED_STATUSES]))
    .groupBy(projectTags.label)
    .orderBy(desc(count()), asc(projectTags.label))
    .limit(limit);
  return rows.map((r) => r.label);
}

/** Projects the viewer is on (active or paused), for linking a collab post. */
export async function listMyProjectOptions(viewer: Viewer): Promise<{ id: string; title: string }[]> {
  return db
    .select({ id: projects.id, title: projects.title })
    .from(projects)
    .where(and(inArray(projects.status, ["active", "paused"]), onTeamSql(viewer.memberId)))
    .orderBy(asc(projects.title));
}

/* ---------- Home (docs/08 §6) ---------- */

export async function getProjectHomeItems(viewer: Viewer): Promise<{
  joinRequestsToDecide: { id: string; projectSlug: string; projectTitle: string; memberName: string }[];
  openRolesForYou: { projectSlug: string; projectTitle: string; roleTitle: string; skills: string[] }[];
  pendingProposals: number | null;
}> {
  if (!can(viewer, "project.view"))
    return { joinRequestsToDecide: [], openRolesForYou: [], pendingProposals: null };

  // "Needs you": requests on projects the viewer leads (a personal feed, not council's whole queue).
  const requests = await db
    .select({
      id: joinRequests.id,
      projectSlug: projects.slug,
      projectTitle: projects.title,
      memberName: members.name,
    })
    .from(joinRequests)
    .innerJoin(projects, eq(projects.id, joinRequests.projectId))
    .innerJoin(members, eq(members.id, joinRequests.memberId))
    .where(
      and(
        eq(joinRequests.status, "pending"),
        sql`exists (select 1 from ${projectMembers} where ${projectMembers.projectId} = ${joinRequests.projectId} and ${projectMembers.memberId} = ${viewer.memberId} and ${projectMembers.role} = 'lead' and ${projectMembers.leftAt} is null)`,
      ),
    )
    .orderBy(asc(joinRequests.createdAt))
    .limit(10);

  // "For you": open roles that overlap the viewer's skills, on projects they aren't on or asking to join.
  const mySkills = (
    await db
      .select({ label: memberSkills.label })
      .from(memberSkills)
      .where(eq(memberSkills.memberId, viewer.memberId))
  ).map((s) => s.label);
  const roleRows = await db
    .select({
      projectSlug: projects.slug,
      projectTitle: projects.title,
      roleTitle: projectRoles.title,
      skills: projectRoles.skills,
      createdAt: projectRoles.createdAt,
    })
    .from(projectRoles)
    .innerJoin(projects, eq(projects.id, projectRoles.projectId))
    .where(
      and(
        eq(projects.status, "active"),
        eq(projectRoles.status, "open"),
        sql`${projectRoles.slots} > 0`,
        sql`not ${onTeamSql(viewer.memberId)}`,
        sql`not exists (select 1 from ${joinRequests} where ${joinRequests.projectId} = ${projects.id} and ${joinRequests.memberId} = ${viewer.memberId} and ${joinRequests.status} = 'pending')`,
      ),
    )
    .orderBy(desc(projectRoles.createdAt))
    .limit(100);
  const ranked = roleRows
    .map((r) => ({ ...r, overlap: skillOverlap(r.skills, mySkills).length }))
    .filter((r) => (mySkills.length ? r.overlap > 0 : true))
    .sort((a, b) => b.overlap - a.overlap || b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, 5)
    .map(({ projectSlug, projectTitle, roleTitle, skills }) => ({
      projectSlug,
      projectTitle,
      roleTitle,
      skills,
    }));

  let pendingProposals: number | null = null;
  if (can(viewer, "project.approve")) {
    const [row] = await db.select({ n: count() }).from(projects).where(eq(projects.status, "proposed"));
    pendingProposals = row?.n ?? 0;
  }
  return { joinRequestsToDecide: requests, openRolesForYou: ranked, pendingProposals };
}

/** "Wins": the latest shipped projects. */
export async function getRecentShippedProjects(
  viewer: Viewer,
  limit: number,
): Promise<{ slug: string; title: string; tagline: string; completedAt: Date }[]> {
  if (!can(viewer, "project.view")) return [];
  const rows = await db
    .select({
      slug: projects.slug,
      title: projects.title,
      tagline: projects.tagline,
      completedAt: projects.completedAt,
    })
    .from(projects)
    .where(and(eq(projects.status, "completed"), sql`${projects.completedAt} is not null`))
    .orderBy(desc(projects.completedAt))
    .limit(Math.max(0, Math.min(limit, 50)));
  return rows.flatMap((r) => (r.completedAt ? [{ ...r, completedAt: r.completedAt }] : []));
}
