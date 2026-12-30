import "server-only";
import { and, asc, count, desc, eq, gte, inArray, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { PersonRef } from "@/components/shared/person-chip";
import {
  TASK_CONTEXT_TYPES,
  type TaskContextRef,
  type TaskContextType,
  type TaskStatus,
} from "@/features/tasks/schema";
import { can, type Viewer } from "@/server/authz/access";
import { canEditTask, canUpdateTaskStatus, canViewTask } from "@/server/authz/policies";
import { db, type Queryable } from "@/server/db";
import {
  contentItems,
  events,
  meetCustomAudience,
  meets,
  members,
  polls,
  projectMembers,
  projects,
  tasks,
} from "@/server/db/schema";
import { audienceVisibleSql } from "./audience";
import { canViewEntity, countComments, entityLink } from "./comments";
import { isMeetVisible } from "./meets";
import { isProjectVisible } from "./projects";

/**
 * Tasks DAL (docs/modules/06, privacy docs/03 §5.7): a task is visible to its assignee, its creator
 * and `task.view_all` holders. Nobody else ever receives a task row, its title or its comments.
 */
export async function canViewTaskById(v: Viewer, id: string, q: Queryable = db): Promise<boolean> {
  const [t] = await q
    .select({ assigneeId: tasks.assigneeId, createdBy: tasks.createdBy })
    .from(tasks)
    .where(eq(tasks.id, id))
    .limit(1);
  return !!t && canViewTask(v, t);
}

const assignee = alias(members, "assignee");
const creator = alias(members, "creator");

export type TaskScope = "assigned" | "created" | "all";
export type ContextLink = { type: TaskContextType; id: string; label: string; href: string };

export type TaskListItem = {
  id: string;
  title: string;
  status: TaskStatus;
  dueDate: string | null;
  createdAt: Date;
  assignee: PersonRef;
  creator: PersonRef | null;
  context: ContextLink | null;
  commentCount: number;
  canUpdateStatus: boolean;
  canEdit: boolean;
};

export type TaskDetail = TaskListItem & { description: string; completedAt: Date | null; updatedAt: Date };

/** SQL version of compareTasks: in progress → to do → done; due date (none last); newest. */
const TASK_ORDER = [
  sql`case ${tasks.status} when 'in_progress' then 0 when 'todo' then 1 else 2 end`,
  sql`${tasks.dueDate} asc nulls last`,
  desc(tasks.createdAt),
];

function visibleTo(v: Viewer): SQL | undefined {
  if (can(v, "task.view_all")) return undefined;
  return or(eq(tasks.assigneeId, v.memberId), eq(tasks.createdBy, v.memberId));
}

function scopeCondition(v: Viewer, scope: TaskScope): SQL | undefined {
  if (scope === "assigned") return eq(tasks.assigneeId, v.memberId);
  if (scope === "created") return eq(tasks.createdBy, v.memberId);
  return visibleTo(v);
}

const taskColumns = {
  id: tasks.id,
  title: tasks.title,
  status: tasks.status,
  dueDate: tasks.dueDate,
  createdAt: tasks.createdAt,
  contextType: tasks.contextType,
  contextId: tasks.contextId,
  assigneeId: tasks.assigneeId,
  assigneeName: assignee.name,
  assigneeAvatar: assignee.avatarUrl,
  createdBy: tasks.createdBy,
  creatorName: creator.name,
  creatorAvatar: creator.avatarUrl,
};

type TaskRow = {
  id: string;
  title: string;
  status: TaskStatus;
  dueDate: string | null;
  createdAt: Date;
  contextType: string | null;
  contextId: string | null;
  assigneeId: string;
  assigneeName: string;
  assigneeAvatar: string | null;
  createdBy: string | null;
  creatorName: string | null;
  creatorAvatar: string | null;
};

function asContextType(value: string | null): TaskContextType | null {
  return value && (TASK_CONTEXT_TYPES as readonly string[]).includes(value)
    ? (value as TaskContextType)
    : null;
}

/** Context labels, only for contexts the viewer can see (a task on a hidden proposal shows no title). */
async function resolveContexts(
  viewer: Viewer,
  rows: readonly { contextType: string | null; contextId: string | null }[],
) {
  const keys = new Map<string, TaskContextRef>();
  for (const r of rows) {
    const type = asContextType(r.contextType);
    if (type && r.contextId) keys.set(`${type}:${r.contextId}`, { type, id: r.contextId });
  }
  const out = new Map<string, ContextLink>();
  await Promise.all(
    [...keys.entries()].map(async ([key, ref]) => {
      if (!(await canViewEntity(viewer, ref.type, ref.id))) return;
      const link = await entityLink(ref.type, ref.id);
      if (link) out.set(key, { type: ref.type, id: ref.id, ...link });
    }),
  );
  return out;
}

async function toItems(viewer: Viewer, rows: TaskRow[]): Promise<TaskListItem[]> {
  const [contexts, commentCounts] = await Promise.all([
    resolveContexts(viewer, rows),
    countComments(
      viewer,
      "task",
      rows.map((r) => r.id),
    ),
  ]);
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    status: r.status,
    dueDate: r.dueDate,
    createdAt: r.createdAt,
    assignee: { id: r.assigneeId, name: r.assigneeName, avatarUrl: r.assigneeAvatar },
    creator:
      r.createdBy && r.creatorName
        ? { id: r.createdBy, name: r.creatorName, avatarUrl: r.creatorAvatar }
        : null,
    context: r.contextType && r.contextId ? (contexts.get(`${r.contextType}:${r.contextId}`) ?? null) : null,
    commentCount: commentCounts.get(r.id) ?? 0,
    canUpdateStatus: canUpdateTaskStatus(viewer, r),
    canEdit: canEditTask(viewer, r),
  }));
}

function baseQuery() {
  return db
    .select(taskColumns)
    .from(tasks)
    .innerJoin(assignee, eq(assignee.id, tasks.assigneeId))
    .leftJoin(creator, eq(creator.id, tasks.createdBy));
}

export const TASK_LIST_LIMIT = 300;

export async function listTasks(
  viewer: Viewer,
  opts: { scope?: TaskScope; status?: TaskStatus } = {},
): Promise<{
  tasks: TaskListItem[];
  counts: Record<TaskStatus, number>;
  scope: TaskScope;
  canViewAll: boolean;
  truncated: boolean;
}> {
  const canViewAll = can(viewer, "task.view_all");
  const scope: TaskScope = opts.scope === "all" && !canViewAll ? "assigned" : (opts.scope ?? "assigned");
  const scopeCond = scopeCondition(viewer, scope);

  const countRows = await db
    .select({ status: tasks.status, n: count() })
    .from(tasks)
    .where(scopeCond)
    .groupBy(tasks.status);
  const counts: Record<TaskStatus, number> = { todo: 0, in_progress: 0, done: 0 };
  for (const r of countRows) counts[r.status] = r.n;

  const rows = await baseQuery()
    .where(and(scopeCond, opts.status ? eq(tasks.status, opts.status) : undefined))
    .orderBy(...TASK_ORDER)
    .limit(TASK_LIST_LIMIT + 1);
  const truncated = rows.length > TASK_LIST_LIMIT;
  return {
    tasks: await toItems(viewer, rows.slice(0, TASK_LIST_LIMIT)),
    counts,
    scope,
    canViewAll,
    truncated,
  };
}

export async function getTask(viewer: Viewer, id: string): Promise<TaskDetail | null> {
  const [row] = await db
    .select({
      ...taskColumns,
      description: tasks.description,
      completedAt: tasks.completedAt,
      updatedAt: tasks.updatedAt,
    })
    .from(tasks)
    .innerJoin(assignee, eq(assignee.id, tasks.assigneeId))
    .leftJoin(creator, eq(creator.id, tasks.createdBy))
    .where(eq(tasks.id, id))
    .limit(1);
  if (!row || !canViewTask(viewer, row)) return null;
  const [item] = await toItems(viewer, [row]);
  return item
    ? { ...item, description: row.description, completedAt: row.completedAt, updatedAt: row.updatedAt }
    : null;
}

export type TaskEditData = {
  id: string;
  title: string;
  description: string;
  assigneeId: string;
  dueDate: string | null;
  context: TaskContextRef | null;
};

/** Edit form data: null when the task doesn't exist or isn't visible; `canEdit` false → "not for you". */
export async function getTaskForEdit(
  viewer: Viewer,
  id: string,
): Promise<{ task: TaskEditData; canEdit: boolean } | null> {
  const [t] = await db.select().from(tasks).where(eq(tasks.id, id)).limit(1);
  if (!t || !canViewTask(viewer, t)) return null;
  const type = asContextType(t.contextType);
  return {
    task: {
      id: t.id,
      title: t.title,
      description: t.description,
      assigneeId: t.assigneeId,
      dueDate: t.dueDate,
      context: type && t.contextId ? { type, id: t.contextId } : null,
    },
    canEdit: canEditTask(viewer, t),
  };
}

/** Projects the viewer currently leads, with their active team (docs/modules/06: leads assign within their project). */
export async function listLedProjects(
  viewer: Viewer,
  q: Queryable = db,
): Promise<{ id: string; title: string; teamIds: string[] }[]> {
  const led = await q
    .select({ id: projects.id, title: projects.title })
    .from(projectMembers)
    .innerJoin(projects, eq(projects.id, projectMembers.projectId))
    .where(
      and(
        eq(projectMembers.memberId, viewer.memberId),
        eq(projectMembers.role, "lead"),
        isNull(projectMembers.leftAt),
        inArray(projects.status, ["active", "paused"]),
      ),
    )
    .orderBy(asc(projects.title));
  if (led.length === 0) return [];
  const team = await q
    .select({ projectId: projectMembers.projectId, memberId: projectMembers.memberId })
    .from(projectMembers)
    .where(
      and(
        inArray(
          projectMembers.projectId,
          led.map((p) => p.id),
        ),
        isNull(projectMembers.leftAt),
      ),
    );
  return led.map((p) => ({ ...p, teamIds: team.filter((t) => t.projectId === p.id).map((t) => t.memberId) }));
}

/** Can this viewer open /tasks/new at all? `task.create`, or leading a project. */
export async function canCreateTasks(viewer: Viewer): Promise<boolean> {
  if (can(viewer, "task.create")) return true;
  return (await listLedProjects(viewer)).length > 0;
}

export type ContextOption = { id: string; label: string; hint?: string };
export type TaskFormOptions = {
  canCreateAny: boolean;
  leadProjects: { id: string; title: string; teamIds: string[] }[];
  members: { id: string; name: string; avatarUrl: string | null }[];
  contexts: Record<TaskContextType, ContextOption[]>;
};

/**
 * Options for the create/edit form, or null when the viewer can't create tasks. Editing passes
 * `forEdit` (the creator may edit their task even after losing `task.create`; the action re-checks).
 */
export async function getTaskFormOptions(
  viewer: Viewer,
  opts: { forEdit?: boolean } = {},
): Promise<TaskFormOptions | null> {
  const canCreateAny =
    can(viewer, "task.create") || (opts.forEdit === true && can(viewer, "task.manage_any"));
  const leadProjects = await listLedProjects(viewer);
  if (!canCreateAny && leadProjects.length === 0 && !opts.forEdit) return null;
  const now = new Date();

  const memberRows = await db
    .select({ id: members.id, name: members.name, avatarUrl: members.avatarUrl })
    .from(members)
    .where(ne(members.status, "inactive"))
    .orderBy(asc(members.name));

  const contexts: Record<TaskContextType, ContextOption[]> = {
    project: [],
    meet: [],
    event: [],
    content_item: [],
    poll: [],
    resource: [],
  };
  if (!canCreateAny) {
    contexts.project = leadProjects.map((p) => ({ id: p.id, label: p.title }));
    return { canCreateAny, leadProjects, members: memberRows, contexts };
  }

  const [projectRows, meetRows, eventRows, contentRows, pollRows, myCustom, myTeams] = await Promise.all([
    db
      .select({
        id: projects.id,
        title: projects.title,
        status: projects.status,
        proposedBy: projects.proposedBy,
      })
      .from(projects)
      .where(inArray(projects.status, ["active", "paused"]))
      .orderBy(asc(projects.title)),
    db
      .select({
        id: meets.id,
        title: meets.title,
        type: meets.type,
        audience: meets.audience,
        projectId: meets.projectId,
        startsAt: meets.startsAt,
      })
      .from(meets)
      .where(
        and(gte(meets.startsAt, new Date(now.getTime() - 14 * 86_400_000)), ne(meets.status, "cancelled")),
      )
      .orderBy(asc(meets.startsAt))
      .limit(40),
    can(viewer, "event.view")
      ? db
          .select({ id: events.id, name: events.name })
          .from(events)
          .where(ne(events.status, "done"))
          .orderBy(asc(events.startsOn))
      : Promise.resolve([]),
    can(viewer, "content.view")
      ? db
          .select({ id: contentItems.id, title: contentItems.title })
          .from(contentItems)
          .where(ne(contentItems.status, "posted"))
          .orderBy(sql`${contentItems.plannedFor} asc nulls last`)
          .limit(50)
      : Promise.resolve([]),
    db
      .select({ id: polls.id, question: polls.question })
      .from(polls)
      .where(
        and(
          eq(polls.status, "open"),
          or(eq(polls.createdBy, viewer.memberId), audienceVisibleSql(polls.audience, viewer)),
        ),
      )
      .orderBy(desc(polls.createdAt))
      .limit(30),
    db
      .select({ meetId: meetCustomAudience.meetId })
      .from(meetCustomAudience)
      .where(eq(meetCustomAudience.memberId, viewer.memberId)),
    db
      .select({ projectId: projectMembers.projectId })
      .from(projectMembers)
      .where(and(eq(projectMembers.memberId, viewer.memberId), isNull(projectMembers.leftAt))),
  ]);
  const custom = new Set(myCustom.map((r) => r.meetId));
  const teams = new Set(myTeams.map((r) => r.projectId));

  contexts.project = projectRows
    .filter((p) => isProjectVisible(viewer, p))
    .map((p) => ({ id: p.id, label: p.title }));
  contexts.meet = meetRows
    .filter((m) =>
      isMeetVisible(viewer, m, {
        inCustomAudience: custom.has(m.id),
        onProjectTeam: !!m.projectId && teams.has(m.projectId),
      }),
    )
    .map((m) => ({ id: m.id, label: m.title, hint: m.startsAt.toISOString() }));
  contexts.event = eventRows.map((e) => ({ id: e.id, label: e.name }));
  contexts.content_item = contentRows.map((c) => ({ id: c.id, label: c.title }));
  contexts.poll = pollRows.map((p) => ({ id: p.id, label: p.question }));
  return { canCreateAny, leadProjects, members: memberRows, contexts };
}

/** Label for a prefilled or existing context, if the viewer can see it (e.g. a resource picked elsewhere). */
export async function describeContext(
  viewer: Viewer,
  ref: TaskContextRef | null,
): Promise<ContextLink | null> {
  if (!ref || !(await canViewEntity(viewer, ref.type, ref.id))) return null;
  const link = await entityLink(ref.type, ref.id);
  return link ? { ...ref, ...link } : null;
}

/** Home: "tasks due" in Needs you. Open tasks assigned to the viewer, in task order. */
export async function getMyOpenTasks(
  viewer: Viewer,
  limit: number,
): Promise<{ id: string; title: string; dueDate: string | null; status: "todo" | "in_progress" }[]> {
  const rows = await db
    .select({ id: tasks.id, title: tasks.title, dueDate: tasks.dueDate, status: tasks.status })
    .from(tasks)
    .where(and(eq(tasks.assigneeId, viewer.memberId), ne(tasks.status, "done")))
    .orderBy(...TASK_ORDER)
    .limit(limit);
  return rows.flatMap((r) =>
    r.status === "done" ? [] : [{ id: r.id, title: r.title, dueDate: r.dueDate, status: r.status }],
  );
}

/** Tasks linked to a context (e.g. an event's planning tasks), filtered to the ones this viewer may see. */
export async function listTasksForContext(
  viewer: Viewer,
  type: TaskContextType,
  id: string,
): Promise<TaskListItem[]> {
  const rows = await baseQuery()
    .where(and(eq(tasks.contextType, type), eq(tasks.contextId, id), visibleTo(viewer)))
    .orderBy(...TASK_ORDER)
    .limit(100);
  return toItems(viewer, rows);
}
