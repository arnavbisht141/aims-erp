import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, type Queryable } from "@/server/db";
import { memberEmails, members, notificationPrefs, notifications } from "@/server/db/schema";
import { renderNotificationEmail } from "@/server/emails/templates";
import { appUrl } from "@/server/env";
import { sendEmail } from "./email";
import { NOTIFICATION_TYPES, type EmailMode, type NotificationType } from "./notification-types";

export type NotifyInput = {
  recipients: readonly string[];
  type: NotificationType;
  title: string;
  body?: string | null;
  link?: string | null;
  actorId?: string | null;
  entity?: { type: string; id: string };
  /** Override the table's email mode (e.g. GBMs email immediately, docs/modules/10). */
  email?: EmailMode;
};

/**
 * The single notification entry point (docs/modules/10 §1). Inserts in-app rows inside the caller's
 * transaction, never notifies the actor about their own action, and schedules immediate emails to
 * run after commit. Digest emails are picked up by the daily cron.
 */
export async function notify(
  q: Queryable,
  input: NotifyInput,
  afterCommit?: (fn: () => Promise<void>) => void,
): Promise<string[]> {
  const recipients = [...new Set(input.recipients)].filter((id) => id && id !== input.actorId);
  if (recipients.length === 0) return [];
  const rows = await q
    .insert(notifications)
    .values(
      recipients.map((recipientId) => ({
        recipientId,
        type: input.type,
        title: input.title,
        body: input.body ?? null,
        link: input.link ?? null,
        actorId: input.actorId ?? null,
        entityType: input.entity?.type ?? null,
        entityId: input.entity?.id ?? null,
      })),
    )
    .returning({ id: notifications.id });
  const mode = input.email ?? NOTIFICATION_TYPES[input.type].email;
  const ids = rows.map((r) => r.id);
  if (mode === "immediate" && afterCommit) afterCommit(() => sendImmediate(ids));
  return ids;
}

/** Send immediate emails for these notification ids, honouring per-category preferences. */
export async function sendImmediate(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const rows = await db
    .select({
      id: notifications.id,
      type: notifications.type,
      title: notifications.title,
      body: notifications.body,
      link: notifications.link,
      recipientId: notifications.recipientId,
      email: memberEmails.email,
      status: members.status,
    })
    .from(notifications)
    .innerJoin(members, eq(members.id, notifications.recipientId))
    .innerJoin(memberEmails, and(eq(memberEmails.memberId, members.id), eq(memberEmails.isPrimary, true)))
    .where(inArray(notifications.id, ids));
  const optedOut = await emailOptOuts(rows.map((r) => r.recipientId));
  for (const r of rows) {
    if (r.status === "inactive") continue;
    const category = NOTIFICATION_TYPES[r.type as NotificationType]?.category;
    if (category && optedOut.has(`${r.recipientId}:${category}`)) continue;
    const { html, text } = await renderNotificationEmail(r, appUrl());
    const result = await sendEmail({ to: r.email, subject: r.title, html, text });
    if (result === "sent") {
      await db.update(notifications).set({ emailedAt: new Date() }).where(eq(notifications.id, r.id));
    }
  }
}

export async function emailOptOuts(memberIds: string[]): Promise<Set<string>> {
  if (memberIds.length === 0) return new Set();
  const prefs = await db
    .select()
    .from(notificationPrefs)
    .where(and(inArray(notificationPrefs.memberId, memberIds), eq(notificationPrefs.emailEnabled, false)));
  return new Set(prefs.map((p) => `${p.memberId}:${p.category}`));
}
