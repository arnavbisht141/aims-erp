import "server-only";
import { and, asc, eq, gte, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import type { PersonRef } from "@/components/shared/person-chip";
import { CONTENT_STATUSES, type ContentPlatform, type ContentStatus } from "@/features/content/schema";
import { istMidnight } from "@/lib/dates";
import { can, type Viewer } from "@/server/authz/access";
import { canEditContentItem } from "@/server/authz/policies";
import { db } from "@/server/db";
import {
  contentCollaborators,
  contentItems,
  type contentPlatformEnum,
  type contentStatusEnum,
  events,
  members,
  projects,
} from "@/server/db/schema";
import { isProjectVisible } from "./projects";

/**
 * Content calendar DAL (docs/modules/09 §3). Everyone with `content.view` sees the calendar
 * [Proposed]; the owner or a `content.manage` holder edits. No approval step [Open C13 default].
 */

// The client-safe lists in features/content/schema.ts must match the Postgres enums exactly.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const _platformsMatch: Same<ContentPlatform, (typeof contentPlatformEnum.enumValues)[number]> = true;
const _statusesMatch: Same<ContentStatus, (typeof contentStatusEnum.enumValues)[number]> = true;

export type ContentCard = {
  id: string;
  title: string;
  platform: ContentPlatform;
  status: ContentStatus;
  plannedFor: Date | null;
  owner: PersonRef | null;
  collaborators: PersonRef[];
  canEdit: boolean;
};

const cardColumns = {
  id: contentItems.id,
  title: contentItems.title,
  platform: contentItems.platform,
  status: contentItems.status,
  plannedFor: contentItems.plannedFor,
  ownerId: contentItems.ownerId,
  ownerName: members.name,
  ownerAvatar: members.avatarUrl,
};

type CardRow = {
  id: string;
  title: string;
  platform: ContentPlatform;
  status: ContentStatus;
  plannedFor: Date | null;
  ownerId: string | null;
  ownerName: string | null;
  ownerAvatar: string | null;
};

async function collaboratorsFor(ids: readonly string[]): Promise<Map<string, PersonRef[]>> {
  const out = new Map<string, PersonRef[]>();
  if (ids.length === 0) return out;
  const rows = await db
    .select({
      itemId: contentCollaborators.contentItemId,
      id: members.id,
      name: members.name,
      avatarUrl: members.avatarUrl,
    })
    .from(contentCollaborators)
    .innerJoin(members, eq(members.id, contentCollaborators.memberId))
    .where(inArray(contentCollaborators.contentItemId, [...ids]))
    .orderBy(asc(members.name));
  for (const r of rows)
    out.set(r.itemId, [...(out.get(r.itemId) ?? []), { id: r.id, name: r.name, avatarUrl: r.avatarUrl }]);
  return out;
}

async function toCards(viewer: Viewer, rows: CardRow[]): Promise<ContentCard[]> {
  const collabs = await collaboratorsFor(rows.map((r) => r.id));
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    platform: r.platform,
    status: r.status,
    plannedFor: r.plannedFor,
    owner: r.ownerId && r.ownerName ? { id: r.ownerId, name: r.ownerName, avatarUrl: r.ownerAvatar } : null,
    collaborators: collabs.get(r.id) ?? [],
    canEdit: canEditContentItem(viewer, r),
  }));
}

function selectCards() {
  return db.select(cardColumns).from(contentItems).leftJoin(members, eq(members.id, contentItems.ownerId));
}

/** Calendar month (IST): items planned in the month, plus unscheduled ideas still in the pipeline. */
export async function listContentForMonth(
  viewer: Viewer,
  year: number,
  month: number,
): Promise<{ items: ContentCard[]; unscheduled: ContentCard[] } | null> {
  if (!can(viewer, "content.view")) return null;
  const from = istMidnight(year, month, 1);
  const to = month === 12 ? istMidnight(year + 1, 1, 1) : istMidnight(year, month + 1, 1);
  const [inMonth, unscheduled] = await Promise.all([
    selectCards()
      .where(and(gte(contentItems.plannedFor, from), lt(contentItems.plannedFor, to)))
      .orderBy(asc(contentItems.plannedFor))
      .limit(500),
    selectCards()
      .where(and(isNull(contentItems.plannedFor), ne(contentItems.status, "posted")))
      .orderBy(asc(contentItems.createdAt))
      .limit(100),
  ]);
  const [items, loose] = await Promise.all([toCards(viewer, inMonth), toCards(viewer, unscheduled)]);
  return { items, unscheduled: loose };
}

/** Board: everything in the pipeline, plus what was posted in the last 30 days. */
export async function listContentBoard(viewer: Viewer): Promise<Record<ContentStatus, ContentCard[]> | null> {
  if (!can(viewer, "content.view")) return null;
  const since = new Date(Date.now() - 30 * 86_400_000);
  const rows = await selectCards()
    .where(or(ne(contentItems.status, "posted"), gte(contentItems.updatedAt, since)))
    .orderBy(sql`${contentItems.plannedFor} asc nulls last`, asc(contentItems.createdAt))
    .limit(500);
  const cards = await toCards(viewer, rows);
  const board = Object.fromEntries(CONTENT_STATUSES.map((s) => [s, [] as ContentCard[]])) as Record<
    ContentStatus,
    ContentCard[]
  >;
  for (const c of cards) board[c.status].push(c);
  return board;
}

export type ContentDetail = ContentCard & {
  brief: string;
  assetUrl: string | null;
  postUrl: string | null;
  event: { id: string; name: string } | null;
  project: { slug: string; title: string } | null;
  createdAt: Date;
  updatedAt: Date;
};

export async function getContentItem(viewer: Viewer, id: string): Promise<ContentDetail | null> {
  if (!can(viewer, "content.view")) return null;
  const [row] = await db
    .select({
      ...cardColumns,
      brief: contentItems.brief,
      assetUrl: contentItems.assetUrl,
      postUrl: contentItems.postUrl,
      eventId: contentItems.eventId,
      projectId: contentItems.projectId,
      createdAt: contentItems.createdAt,
      updatedAt: contentItems.updatedAt,
    })
    .from(contentItems)
    .leftJoin(members, eq(members.id, contentItems.ownerId))
    .where(eq(contentItems.id, id))
    .limit(1);
  if (!row) return null;
  const [[card], event, project] = await Promise.all([
    toCards(viewer, [row]),
    row.eventId && can(viewer, "event.view")
      ? db
          .select({ id: events.id, name: events.name })
          .from(events)
          .where(eq(events.id, row.eventId))
          .limit(1)
      : Promise.resolve([]),
    row.projectId
      ? db
          .select({
            slug: projects.slug,
            title: projects.title,
            status: projects.status,
            proposedBy: projects.proposedBy,
          })
          .from(projects)
          .where(eq(projects.id, row.projectId))
          .limit(1)
      : Promise.resolve([]),
  ]);
  if (!card) return null;
  const p = project[0];
  return {
    ...card,
    brief: row.brief,
    assetUrl: row.assetUrl,
    postUrl: row.postUrl,
    event: event[0] ?? null,
    project: p && isProjectVisible(viewer, p) ? { slug: p.slug, title: p.title } : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export type ContentEditData = {
  id: string;
  title: string;
  platform: ContentPlatform;
  plannedFor: Date | null;
  status: ContentStatus;
  ownerId: string | null;
  collaboratorIds: string[];
  brief: string;
  assetUrl: string | null;
  postUrl: string | null;
  eventId: string | null;
  projectId: string | null;
  /** Names for the linked event/project, so the form can show them even when they're not in the pickers. */
  eventLabel: string | null;
  projectLabel: string | null;
  /** The current owner and collaborators with names, to keep them pickable after they graduate. */
  people: PersonRef[];
};

export async function getContentForEdit(
  viewer: Viewer,
  id: string,
): Promise<{ item: ContentEditData; canEdit: boolean } | null> {
  if (!can(viewer, "content.view")) return null;
  const [c] = await db.select().from(contentItems).where(eq(contentItems.id, id)).limit(1);
  if (!c) return null;
  const [collabs, owner, event, project] = await Promise.all([
    collaboratorsFor([c.id]).then((m) => m.get(c.id) ?? []),
    c.ownerId
      ? db
          .select({ id: members.id, name: members.name, avatarUrl: members.avatarUrl })
          .from(members)
          .where(eq(members.id, c.ownerId))
          .limit(1)
      : Promise.resolve([]),
    c.eventId && can(viewer, "event.view")
      ? db.select({ name: events.name }).from(events).where(eq(events.id, c.eventId)).limit(1)
      : Promise.resolve([]),
    c.projectId
      ? db
          .select({ title: projects.title, status: projects.status, proposedBy: projects.proposedBy })
          .from(projects)
          .where(eq(projects.id, c.projectId))
          .limit(1)
      : Promise.resolve([]),
  ]);
  const p = project[0];
  return {
    item: {
      id: c.id,
      title: c.title,
      platform: c.platform,
      plannedFor: c.plannedFor,
      status: c.status,
      ownerId: c.ownerId,
      collaboratorIds: collabs.map((x) => x.id),
      brief: c.brief,
      assetUrl: c.assetUrl,
      postUrl: c.postUrl,
      eventId: c.eventId,
      projectId: c.projectId,
      eventLabel: c.eventId ? (event[0]?.name ?? "An event you can't open") : null,
      projectLabel: p ? (isProjectVisible(viewer, p) ? p.title : "A project you can't open") : null,
      people: [...owner, ...collabs],
    },
    canEdit: canEditContentItem(viewer, c),
  };
}

/** Pickers for the content form: people, events in progress, projects the viewer can see. */
export async function getContentFormOptions(viewer: Viewer): Promise<{
  members: PersonRef[];
  events: { id: string; label: string }[];
  projects: { id: string; label: string }[];
}> {
  const [memberRows, eventRows, projectRows] = await Promise.all([
    db
      .select({ id: members.id, name: members.name, avatarUrl: members.avatarUrl })
      .from(members)
      .where(and(ne(members.status, "inactive"), ne(members.status, "alumni")))
      .orderBy(asc(members.name)),
    can(viewer, "event.view")
      ? db
          .select({ id: events.id, label: events.name })
          .from(events)
          .where(ne(events.status, "done"))
          .orderBy(asc(events.startsOn))
      : Promise.resolve([]),
    db
      .select({
        id: projects.id,
        title: projects.title,
        status: projects.status,
        proposedBy: projects.proposedBy,
      })
      .from(projects)
      .where(inArray(projects.status, ["active", "paused", "completed"]))
      .orderBy(asc(projects.title)),
  ]);
  return {
    members: memberRows,
    events: eventRows,
    projects: projectRows
      .filter((p) => isProjectVisible(viewer, p))
      .map((p) => ({ id: p.id, label: p.title })),
  };
}
