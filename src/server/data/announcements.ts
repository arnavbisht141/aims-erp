import "server-only";
import { and, count, desc, eq, exists, inArray, or, sql } from "drizzle-orm";
import type { PersonRef } from "@/components/shared/person-chip";
import type { AnnouncementKind } from "@/features/announcements/schema";
import { audienceLabel, type SimpleAudience } from "@/features/polls/audience";
import type { Audience } from "@/lib/audience";
import { can, type Viewer } from "@/server/authz/access";
import { db, type Queryable } from "@/server/db";
import {
  announcementReactions,
  announcementReads,
  announcements,
  members,
  REACTION_EMOJI,
} from "@/server/db/schema";
import { audienceVisibleSql, isAnnouncementVisible } from "./audience";
import { countComments } from "./comments";

/** Announcements DAL (docs/modules/09 §1). Visible to the audience (seniors see all) and the author. */
export async function canViewAnnouncementById(v: Viewer, id: string, q: Queryable = db): Promise<boolean> {
  const [a] = await q
    .select({ audience: announcements.audience, authorId: announcements.authorId })
    .from(announcements)
    .where(eq(announcements.id, id))
    .limit(1);
  return !!a && isAnnouncementVisible(v, a);
}

/** Poster, or anyone who can post announcements (docs/modules/09 §1). */
export const canEditAnnouncement = (v: Viewer, a: { authorId: string | null }) =>
  a.authorId === v.memberId || can(v, "announcement.post");

export type ReactionEmoji = (typeof REACTION_EMOJI)[number];
export type ReactionSummary = { emoji: ReactionEmoji; count: number; mine: boolean };

export type AnnouncementItem = {
  id: string;
  title: string;
  bodyMd: string;
  kind: AnnouncementKind;
  audienceLabel: string;
  isEveryone: boolean;
  pinned: boolean;
  important: boolean;
  ctaLabel: string | null;
  ctaUrl: string | null;
  coverUrl: string | null;
  createdAt: Date;
  edited: boolean;
  author: PersonRef | null;
  reactions: ReactionSummary[];
  commentCount: number;
  unread: boolean;
  canEdit: boolean;
};

function visibleWhere(v: Viewer) {
  return or(eq(announcements.authorId, v.memberId), audienceVisibleSql(announcements.audience, v));
}

const readByMe = (v: Viewer) =>
  db
    .select({ one: sql`1` })
    .from(announcementReads)
    .where(
      and(eq(announcementReads.announcementId, announcements.id), eq(announcementReads.memberId, v.memberId)),
    );

function selectFeed(v: Viewer) {
  return db
    .select({
      id: announcements.id,
      title: announcements.title,
      bodyMd: announcements.bodyMd,
      kind: announcements.kind,
      audience: announcements.audience,
      pinned: announcements.pinned,
      important: announcements.important,
      ctaLabel: announcements.ctaLabel,
      ctaUrl: announcements.ctaUrl,
      coverUrl: announcements.coverUrl,
      createdAt: announcements.createdAt,
      updatedAt: announcements.updatedAt,
      authorId: announcements.authorId,
      authorName: members.name,
      authorAvatar: members.avatarUrl,
      read: exists(readByMe(v)).mapWith(Boolean),
    })
    .from(announcements)
    .leftJoin(members, eq(members.id, announcements.authorId));
}

type FeedRow = {
  id: string;
  title: string;
  bodyMd: string;
  kind: AnnouncementKind;
  audience: Audience;
  pinned: boolean;
  important: boolean;
  ctaLabel: string | null;
  ctaUrl: string | null;
  coverUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
  authorId: string | null;
  authorName: string | null;
  authorAvatar: string | null;
  read: boolean;
};

async function reactionSummaries(v: Viewer, ids: readonly string[]): Promise<Map<string, ReactionSummary[]>> {
  const out = new Map<string, ReactionSummary[]>();
  if (ids.length === 0) return out;
  const rows = await db
    .select({
      announcementId: announcementReactions.announcementId,
      emoji: announcementReactions.emoji,
      n: count(),
      mine: sql<boolean>`bool_or(${announcementReactions.memberId} = ${v.memberId})`,
    })
    .from(announcementReactions)
    .where(inArray(announcementReactions.announcementId, [...ids]))
    .groupBy(announcementReactions.announcementId, announcementReactions.emoji);
  for (const id of ids) {
    out.set(
      id,
      REACTION_EMOJI.map((emoji) => {
        const r = rows.find((x) => x.announcementId === id && x.emoji === emoji);
        return { emoji, count: r?.n ?? 0, mine: Boolean(r?.mine) };
      }),
    );
  }
  return out;
}

async function toItems(v: Viewer, rows: FeedRow[]): Promise<AnnouncementItem[]> {
  const ids = rows.map((r) => r.id);
  const [reactions, comments] = await Promise.all([
    reactionSummaries(v, ids),
    countComments(v, "announcement", ids),
  ]);
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    bodyMd: r.bodyMd,
    kind: r.kind,
    audienceLabel: audienceLabel(r.audience),
    isEveryone: r.audience.kind === "all",
    pinned: r.pinned,
    important: r.important,
    ctaLabel: r.ctaLabel,
    ctaUrl: r.ctaUrl,
    coverUrl: r.coverUrl,
    createdAt: r.createdAt,
    edited: r.updatedAt.getTime() - r.createdAt.getTime() > 60_000,
    author:
      r.authorId && r.authorName ? { id: r.authorId, name: r.authorName, avatarUrl: r.authorAvatar } : null,
    reactions: reactions.get(r.id) ?? [],
    commentCount: comments.get(r.id) ?? 0,
    unread: r.authorId !== v.memberId && !r.read,
    canEdit: canEditAnnouncement(v, r),
  }));
}

/** The feed: pinned first, then newest. */
export async function listAnnouncements(
  viewer: Viewer,
  opts: { kind?: AnnouncementKind; limit?: number } = {},
): Promise<AnnouncementItem[]> {
  const rows = await selectFeed(viewer)
    .where(and(visibleWhere(viewer), opts.kind ? eq(announcements.kind, opts.kind) : undefined))
    .orderBy(desc(announcements.pinned), desc(announcements.createdAt))
    .limit(Math.min(opts.limit ?? 50, 100));
  return toItems(viewer, rows);
}

export async function getAnnouncement(viewer: Viewer, id: string): Promise<AnnouncementItem | null> {
  const [row] = await selectFeed(viewer).where(eq(announcements.id, id)).limit(1);
  if (!row || !isAnnouncementVisible(viewer, row)) return null;
  const [item] = await toItems(viewer, [row]);
  return item ?? null;
}

export type AnnouncementEditData = {
  id: string;
  title: string;
  bodyMd: string;
  kind: AnnouncementKind;
  audience: SimpleAudience;
  pinned: boolean;
  important: boolean;
  ctaLabel: string | null;
  ctaUrl: string | null;
  coverUrl: string | null;
};

function toSimpleAudience(a: Audience): SimpleAudience {
  if (a.kind === "tiers") return { kind: "tiers", tiers: a.tiers };
  if (a.kind === "years") return { kind: "years", years: a.years.filter((y) => y >= 1 && y <= 4) };
  return { kind: "all" };
}

export async function getAnnouncementForEdit(
  viewer: Viewer,
  id: string,
): Promise<{ announcement: AnnouncementEditData; canEdit: boolean } | null> {
  const [a] = await db.select().from(announcements).where(eq(announcements.id, id)).limit(1);
  if (!a || !isAnnouncementVisible(viewer, a)) return null;
  return {
    announcement: {
      id: a.id,
      title: a.title,
      bodyMd: a.bodyMd,
      kind: a.kind,
      audience: toSimpleAudience(a.audience),
      pinned: a.pinned,
      important: a.important,
      ctaLabel: a.ctaLabel,
      ctaUrl: a.ctaUrl,
      coverUrl: a.coverUrl,
    },
    canEdit: canEditAnnouncement(viewer, a),
  };
}

/** Markdown-lite → one plain line for previews. */
export function previewText(md: string, max = 140): string {
  const flat = md
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s*(?:[-*•]|\d+[.)])\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

/** Home: announcements (pinned first) and wins. */
export async function getHomeAnnouncements(
  viewer: Viewer,
  limit: number,
): Promise<
  {
    id: string;
    title: string;
    kind: "normal" | "win";
    pinned: boolean;
    important: boolean;
    createdAt: Date;
    authorName: string | null;
    bodyPreview: string;
    unread: boolean;
  }[]
> {
  const rows = await selectFeed(viewer)
    .where(visibleWhere(viewer))
    .orderBy(desc(announcements.pinned), desc(announcements.createdAt))
    .limit(limit);
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    kind: r.kind,
    pinned: r.pinned,
    important: r.important,
    createdAt: r.createdAt,
    authorName: r.authorName,
    bodyPreview: previewText(r.bodyMd),
    unread: r.authorId !== viewer.memberId && !r.read,
  }));
}
