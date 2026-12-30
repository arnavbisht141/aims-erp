"use server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { memberBadges, notificationPrefs, notifications } from "@/server/db/schema";
import { NOTIFICATION_CATEGORIES } from "@/server/services/notification-types";
import { action } from "./_action";

/** Mark one of *your* notifications read. Someone else's id simply matches nothing. */
export const markNotificationRead = action(
  z.object({ id: z.uuid() }),
  async ({ id }, { viewer, tx, now }) => {
    await tx
      .update(notifications)
      .set({ readAt: now })
      .where(
        and(
          eq(notifications.id, id),
          eq(notifications.recipientId, viewer.memberId),
          isNull(notifications.readAt),
        ),
      );
    return { id };
  },
);

export const markAllNotificationsRead = action(z.object({}), async (_input, { viewer, tx, now }) => {
  const rows = await tx
    .update(notifications)
    .set({ readAt: now })
    .where(and(eq(notifications.recipientId, viewer.memberId), isNull(notifications.readAt)))
    .returning({ id: notifications.id });
  return { count: rows.length };
});

const categories = Object.keys(NOTIFICATION_CATEGORIES) as [
  keyof typeof NOTIFICATION_CATEGORIES,
  ...(keyof typeof NOTIFICATION_CATEGORIES)[],
];

/** Email per category on/off. In-app notifications are always on (docs/modules/10). */
export const setEmailPreference = action(
  z.object({ category: z.enum(categories), emailEnabled: z.boolean() }),
  async ({ category, emailEnabled }, { viewer, tx }) => {
    await tx
      .insert(notificationPrefs)
      .values({ memberId: viewer.memberId, category, emailEnabled })
      .onConflictDoUpdate({
        target: [notificationPrefs.memberId, notificationPrefs.category],
        set: { emailEnabled },
      });
    return { category, emailEnabled };
  },
);

/** After Home shows the celebration, stamp the viewer's new badges so it happens only once. */
export const markBadgesCelebrated = action(z.object({}), async (_input, { viewer, tx, now }) => {
  const rows = await tx
    .update(memberBadges)
    .set({ celebratedAt: now })
    .where(and(eq(memberBadges.memberId, viewer.memberId), isNull(memberBadges.celebratedAt)))
    .returning({ id: memberBadges.id });
  return { count: rows.length };
});
