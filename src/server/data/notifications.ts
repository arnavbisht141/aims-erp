import "server-only";
import { and, asc, count, desc, eq, isNull } from "drizzle-orm";
import type { Viewer } from "@/server/authz/access";
import { db } from "@/server/db";
import { badges, memberBadges, members, notificationPrefs, notifications } from "@/server/db/schema";
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_TYPES,
  type NotificationCategory,
  type NotificationType,
} from "@/server/services/notification-types";

export type InboxItem = {
  id: string;
  type: string;
  category: NotificationCategory | null;
  title: string;
  body: string | null;
  link: string | null;
  readAt: Date | null;
  createdAt: Date;
  actor: { id: string; name: string; avatarUrl: string | null } | null;
};

/** A member only ever reads their own notifications (kept 90 days, docs/modules/10). */
export async function listNotifications(viewer: Viewer, limit = 100): Promise<InboxItem[]> {
  const rows = await db
    .select({
      id: notifications.id,
      type: notifications.type,
      title: notifications.title,
      body: notifications.body,
      link: notifications.link,
      readAt: notifications.readAt,
      createdAt: notifications.createdAt,
      actorId: members.id,
      actorName: members.name,
      actorAvatar: members.avatarUrl,
    })
    .from(notifications)
    .leftJoin(members, eq(members.id, notifications.actorId))
    .where(eq(notifications.recipientId, viewer.memberId))
    .orderBy(desc(notifications.createdAt))
    .limit(limit);
  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    category: NOTIFICATION_TYPES[r.type as NotificationType]?.category ?? null,
    title: r.title,
    body: r.body,
    link: r.link,
    readAt: r.readAt,
    createdAt: r.createdAt,
    actor: r.actorId && r.actorName ? { id: r.actorId, name: r.actorName, avatarUrl: r.actorAvatar } : null,
  }));
}

export async function unreadCount(viewer: Viewer): Promise<number> {
  const [r] = await db
    .select({ n: count() })
    .from(notifications)
    .where(and(eq(notifications.recipientId, viewer.memberId), isNull(notifications.readAt)));
  return r?.n ?? 0;
}

export async function getNotificationPrefs(
  viewer: Viewer,
): Promise<{ category: NotificationCategory; label: string; emailEnabled: boolean }[]> {
  const rows = await db
    .select()
    .from(notificationPrefs)
    .where(eq(notificationPrefs.memberId, viewer.memberId));
  const off = new Set(rows.filter((r) => !r.emailEnabled).map((r) => r.category));
  return (Object.keys(NOTIFICATION_CATEGORIES) as NotificationCategory[])
    .filter((c) => c !== "admin")
    .map((c) => ({ category: c, label: NOTIFICATION_CATEGORIES[c], emailEnabled: !off.has(c) }));
}

export type UncelebratedBadge = {
  key: string;
  name: string;
  description: string;
  level: number;
  message: string | null;
};

/**
 * Badges the viewer earned but hasn't seen celebrated yet (docs/modules/10 §2: celebrated once, the
 * next time they open the app). Home shows them, then calls markBadgesCelebrated.
 */
export async function getUncelebratedBadges(viewer: Viewer): Promise<UncelebratedBadge[]> {
  return db
    .select({
      key: badges.key,
      name: badges.name,
      description: badges.description,
      level: memberBadges.level,
      message: memberBadges.message,
    })
    .from(memberBadges)
    .innerJoin(badges, eq(badges.key, memberBadges.badgeKey))
    .where(and(eq(memberBadges.memberId, viewer.memberId), isNull(memberBadges.celebratedAt)))
    .orderBy(asc(memberBadges.awardedAt));
}
