import "server-only";
import { and, asc, count, eq, inArray, isNull, ne } from "drizzle-orm";
import type { PersonRef } from "@/components/shared/person-chip";
import type { CommentParentType } from "@/features/comments/schema";
import { buildViewer, can, type Viewer } from "@/server/authz/access";
import { canDeleteComment, canEditComment, canViewTask } from "@/server/authz/policies";
import { resolveTier } from "@/server/authz/tier";
import { db, type Queryable } from "@/server/db";
import {
  announcements,
  comments,
  contentItems,
  events,
  meetCustomAudience,
  meets,
  memberRoles,
  members,
  opportunities,
  polls,
  projectMembers,
  projects,
  projectUpdates,
  resources,
  roleDefinitions,
  tasks,
} from "@/server/db/schema";
import { isAnnouncementVisible, isPollVisible } from "./audience";
import { isMeetVisible } from "./meets";
import { isOpportunityVisible } from "./opportunities";
import { isProjectVisible } from "./projects";
import { isResourceVisible } from "./resources";
import { getSettings, loadSettings } from "./settings";

/**
 * Comments DAL (docs/modules/06). The one rule: a comment's visibility is its parent's visibility,
 * so nothing here returns or accepts a comment on something the viewer can't see.
 *
 * `canViewEntity` takes an optional Queryable so server actions can run the same check inside
 * their transaction (`ctx.tx`). It applies each module's pure visibility rule (isMeetVisible,
 * isProjectVisible, …) to a row loaded on that connection.
 */
export type EntityType = CommentParentType | "event" | "content_item";

export async function canViewEntity(
  v: Viewer,
  type: EntityType,
  id: string,
  q: Queryable = db,
): Promise<boolean> {
  switch (type) {
    case "task": {
      const [t] = await q
        .select({ assigneeId: tasks.assigneeId, createdBy: tasks.createdBy })
        .from(tasks)
        .where(eq(tasks.id, id))
        .limit(1);
      return !!t && canViewTask(v, t);
    }
    case "poll": {
      const [p] = await q
        .select({ audience: polls.audience, createdBy: polls.createdBy })
        .from(polls)
        .where(eq(polls.id, id))
        .limit(1);
      return !!p && isPollVisible(v, p);
    }
    case "announcement": {
      const [a] = await q
        .select({ audience: announcements.audience, authorId: announcements.authorId })
        .from(announcements)
        .where(eq(announcements.id, id))
        .limit(1);
      return !!a && isAnnouncementVisible(v, a);
    }
    case "meet": {
      const [m] = await q
        .select({ id: meets.id, type: meets.type, audience: meets.audience, projectId: meets.projectId })
        .from(meets)
        .where(eq(meets.id, id))
        .limit(1);
      if (!m) return false;
      const [custom, team] = await Promise.all([
        m.audience.kind === "custom"
          ? q
              .select({ id: meetCustomAudience.memberId })
              .from(meetCustomAudience)
              .where(and(eq(meetCustomAudience.meetId, m.id), eq(meetCustomAudience.memberId, v.memberId)))
              .limit(1)
          : Promise.resolve([]),
        m.projectId
          ? q
              .select({ id: projectMembers.id })
              .from(projectMembers)
              .where(
                and(
                  eq(projectMembers.projectId, m.projectId),
                  eq(projectMembers.memberId, v.memberId),
                  isNull(projectMembers.leftAt),
                ),
              )
              .limit(1)
          : Promise.resolve([]),
      ]);
      return isMeetVisible(v, m, { inCustomAudience: custom.length > 0, onProjectTeam: team.length > 0 });
    }
    case "project": {
      const [p] = await q
        .select({ status: projects.status, proposedBy: projects.proposedBy })
        .from(projects)
        .where(eq(projects.id, id))
        .limit(1);
      return !!p && isProjectVisible(v, p);
    }
    case "project_update": {
      const [u] = await q
        .select({ status: projects.status, proposedBy: projects.proposedBy })
        .from(projectUpdates)
        .innerJoin(projects, eq(projects.id, projectUpdates.projectId))
        .where(eq(projectUpdates.id, id))
        .limit(1);
      return !!u && isProjectVisible(v, u);
    }
    case "opportunity": {
      const [o] = await q
        .select({ hiddenAt: opportunities.hiddenAt, postedBy: opportunities.postedBy })
        .from(opportunities)
        .where(eq(opportunities.id, id))
        .limit(1);
      return !!o && isOpportunityVisible(v, o);
    }
    case "resource": {
      const [r] = await q
        .select({ reviewStatus: resources.reviewStatus, submittedBy: resources.submittedBy })
        .from(resources)
        .where(eq(resources.id, id))
        .limit(1);
      return !!r && isResourceVisible(v, r);
    }
    case "event": {
      if (!can(v, "event.view")) return false;
      const [e] = await q.select({ id: events.id }).from(events).where(eq(events.id, id)).limit(1);
      return !!e;
    }
    case "content_item": {
      if (!can(v, "content.view")) return false;
      const [c] = await q
        .select({ id: contentItems.id })
        .from(contentItems)
        .where(eq(contentItems.id, id))
        .limit(1);
      return !!c;
    }
    default:
      return false;
  }
}

/**
 * Title and in-app link for an entity. Callers must check `canViewEntity` first: this returns the
 * title of anything that exists.
 */
export async function entityLink(
  type: EntityType,
  id: string,
  q: Queryable = db,
): Promise<{ label: string; href: string } | null> {
  switch (type) {
    case "task": {
      const [r] = await q.select({ label: tasks.title }).from(tasks).where(eq(tasks.id, id)).limit(1);
      return r ? { label: r.label, href: `/tasks/${id}` } : null;
    }
    case "poll": {
      const [r] = await q.select({ label: polls.question }).from(polls).where(eq(polls.id, id)).limit(1);
      return r ? { label: r.label, href: `/polls/${id}` } : null;
    }
    case "announcement": {
      const [r] = await q
        .select({ label: announcements.title })
        .from(announcements)
        .where(eq(announcements.id, id))
        .limit(1);
      return r ? { label: r.label, href: `/announcements/${id}` } : null;
    }
    case "meet": {
      const [r] = await q.select({ label: meets.title }).from(meets).where(eq(meets.id, id)).limit(1);
      return r ? { label: r.label, href: `/meets/${id}` } : null;
    }
    case "project": {
      const [r] = await q
        .select({ label: projects.title, slug: projects.slug })
        .from(projects)
        .where(eq(projects.id, id))
        .limit(1);
      return r ? { label: r.label, href: `/projects/${r.slug}` } : null;
    }
    case "project_update": {
      const [r] = await q
        .select({ label: projects.title, slug: projects.slug })
        .from(projectUpdates)
        .innerJoin(projects, eq(projects.id, projectUpdates.projectId))
        .where(eq(projectUpdates.id, id))
        .limit(1);
      return r ? { label: `Update on ${r.label}`, href: `/projects/${r.slug}` } : null;
    }
    case "opportunity": {
      const [r] = await q
        .select({ label: opportunities.title })
        .from(opportunities)
        .where(eq(opportunities.id, id))
        .limit(1);
      return r ? { label: r.label, href: `/opportunities/${id}` } : null;
    }
    case "resource": {
      const [r] = await q
        .select({ label: resources.title })
        .from(resources)
        .where(eq(resources.id, id))
        .limit(1);
      return r ? { label: r.label, href: `/resources/${id}` } : null;
    }
    case "event": {
      const [r] = await q.select({ label: events.name }).from(events).where(eq(events.id, id)).limit(1);
      return r ? { label: r.label, href: `/events/${id}` } : null;
    }
    case "content_item": {
      const [r] = await q
        .select({ label: contentItems.title })
        .from(contentItems)
        .where(eq(contentItems.id, id))
        .limit(1);
      return r ? { label: r.label, href: `/content/${id}` } : null;
    }
    default:
      return null;
  }
}

/**
 * Viewers for other members, loaded on the caller's connection. Used to notify an @mentioned person
 * only when they can see the thread (a mention must never leak a comment on a council-only task).
 */
export async function viewersForMembers(
  q: Queryable,
  memberIds: readonly string[],
  now: Date,
): Promise<Viewer[]> {
  if (memberIds.length === 0) return [];
  const [rows, grants, settings] = await Promise.all([
    q
      .select({
        id: members.id,
        name: members.name,
        avatarUrl: members.avatarUrl,
        gradYear: members.gradYear,
        status: members.status,
        isTechAdmin: members.isTechAdmin,
        tierOverride: members.tierOverride,
        tierOverrideUntil: members.tierOverrideUntil,
        onboardedAt: members.onboardedAt,
      })
      .from(members)
      .where(inArray(members.id, [...memberIds])),
    q
      .select({
        memberId: memberRoles.memberId,
        roleKey: memberRoles.roleKey,
        expiresAt: memberRoles.expiresAt,
        revokedAt: memberRoles.revokedAt,
        permissions: roleDefinitions.permissions,
      })
      .from(memberRoles)
      .innerJoin(roleDefinitions, eq(roleDefinitions.key, memberRoles.roleKey))
      .where(and(inArray(memberRoles.memberId, [...memberIds]), isNull(memberRoles.revokedAt))),
    loadSettings(q),
  ]);
  const out: Viewer[] = [];
  for (const m of rows) {
    const v = buildViewer(
      `member-${m.id}`,
      m,
      grants.filter((g) => g.memberId === m.id),
      now,
      settings.rollover,
    );
    if (v) out.push(v);
  }
  return out;
}

export type CommentView = {
  id: string;
  body: string;
  author: (PersonRef & { honorable: boolean }) | null;
  createdAt: Date;
  editedAt: Date | null;
  isOwn: boolean;
  canEdit: boolean;
  canDelete: boolean;
};

export type MentionOption = { id: string; name: string; avatarUrl: string | null };

export type CommentThreadData = {
  comments: CommentView[];
  canPost: boolean;
  mentionOptions: MentionOption[];
};

/** The thread for a parent, or null when the viewer can't see the parent (render nothing). */
export async function listComments(
  viewer: Viewer,
  parentType: CommentParentType,
  parentId: string,
): Promise<CommentThreadData | null> {
  if (!(await canViewEntity(viewer, parentType, parentId))) return null;
  const rows = await db
    .select({
      id: comments.id,
      body: comments.body,
      authorId: comments.authorId,
      authorName: members.name,
      authorAvatar: members.avatarUrl,
      gradYear: members.gradYear,
      tierOverride: members.tierOverride,
      tierOverrideUntil: members.tierOverrideUntil,
      createdAt: comments.createdAt,
      editedAt: comments.editedAt,
    })
    .from(comments)
    .leftJoin(members, eq(members.id, comments.authorId))
    .where(
      and(eq(comments.parentType, parentType), eq(comments.parentId, parentId), isNull(comments.deletedAt)),
    )
    .orderBy(asc(comments.createdAt));

  const { rollover } = await getSettings();
  const now = new Date();
  const canPost = can(viewer, "comment.post");

  return {
    comments: rows.map((r) => ({
      id: r.id,
      body: r.body,
      author:
        r.authorId && r.authorName && r.gradYear !== null
          ? {
              id: r.authorId,
              name: r.authorName,
              avatarUrl: r.authorAvatar,
              honorable:
                resolveTier(
                  {
                    gradYear: r.gradYear,
                    tierOverride: r.tierOverride,
                    tierOverrideUntil: r.tierOverrideUntil,
                  },
                  now,
                  rollover,
                ) === "honorable",
            }
          : null,
      createdAt: r.createdAt,
      editedAt: r.editedAt,
      isOwn: r.authorId === viewer.memberId,
      canEdit: canEditComment(viewer, r),
      canDelete: canDeleteComment(viewer, r),
    })),
    canPost,
    mentionOptions: canPost ? await listMentionOptions(viewer) : [],
  };
}

/** Everyone who can be @mentioned: active and alumni members (never inactive). Names and photos only. */
export async function listMentionOptions(viewer: Viewer): Promise<MentionOption[]> {
  if (!can(viewer, "people.view")) return [];
  return db
    .select({ id: members.id, name: members.name, avatarUrl: members.avatarUrl })
    .from(members)
    .where(ne(members.status, "inactive"))
    .orderBy(asc(members.name));
}

/**
 * Comment counts for parents the caller has already filtered for visibility (task rows, the
 * announcement feed). Counts only, never bodies.
 */
export async function countComments(
  _viewer: Viewer,
  parentType: CommentParentType,
  parentIds: readonly string[],
): Promise<Map<string, number>> {
  if (parentIds.length === 0) return new Map();
  const rows = await db
    .select({ parentId: comments.parentId, n: count() })
    .from(comments)
    .where(
      and(
        eq(comments.parentType, parentType),
        inArray(comments.parentId, [...parentIds]),
        isNull(comments.deletedAt),
      ),
    )
    .groupBy(comments.parentId);
  return new Map(rows.map((r) => [r.parentId, r.n]));
}
