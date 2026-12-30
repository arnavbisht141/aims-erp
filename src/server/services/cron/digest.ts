import "server-only";
import { and, asc, eq, gte, inArray, isNull, lte, ne } from "drizzle-orm";
import { istDateString } from "@/lib/dates";
import { firstName } from "@/lib/format";
import { loadSettings } from "@/server/data/settings";
import { db } from "@/server/db";
import { digestRuns, memberEmails, members, notifications } from "@/server/db/schema";
import { renderDigestEmail, type DigestItem } from "@/server/emails/templates";
import { appUrl } from "@/server/env";
import { sendEmail } from "@/server/services/email";
import { NOTIFICATION_TYPES, type NotificationType } from "@/server/services/notification-types";
import { emailOptOuts } from "@/server/services/notify";
import { DAY_MS, type JobCounts } from "./shared";

/** Look back this far for unemailed notifications, so one missed cron day doesn't drop anything. */
export const DIGEST_WINDOW_DAYS = 3;
const MAX_ITEMS = 15;

/** Notification types that ever reach email. Immediate ones land here only if their email didn't go out. */
const EMAIL_TYPES = (Object.keys(NOTIFICATION_TYPES) as NotificationType[]).filter(
  (t) => NOTIFICATION_TYPES[t].email !== "none",
);

export function digestSubject(n: number): string {
  return `${n} ${n === 1 ? "thing" : "things"} from AIMS today`;
}

/**
 * The daily digest (docs/modules/10 §1): one email per member per IST day with their unread,
 * not-yet-emailed notifications, honouring per-category opt-outs and the global email switch.
 * Idempotent: a member's `digest_runs` row for today is claimed before sending and released if the
 * send fails, so re-running the cron never emails anyone twice.
 */
export async function sendDailyDigests(now: Date): Promise<JobCounts> {
  const settings = await loadSettings();
  if (!settings.emailEnabled) return { sent: 0, skipped: "email is switched off in settings" };

  const runDate = istDateString(now);
  const rows = await db
    .select({
      id: notifications.id,
      recipientId: notifications.recipientId,
      type: notifications.type,
      title: notifications.title,
      body: notifications.body,
      link: notifications.link,
      name: members.name,
    })
    .from(notifications)
    .innerJoin(members, eq(members.id, notifications.recipientId))
    .where(
      and(
        isNull(notifications.emailedAt),
        isNull(notifications.readAt),
        gte(notifications.createdAt, new Date(now.getTime() - DIGEST_WINDOW_DAYS * DAY_MS)),
        lte(notifications.createdAt, now),
        inArray(notifications.type, EMAIL_TYPES),
        ne(members.status, "inactive"),
      ),
    )
    .orderBy(asc(notifications.createdAt));
  if (rows.length === 0) return { sent: 0, members: 0 };

  const byMember = new Map<string, typeof rows>();
  for (const r of rows) byMember.set(r.recipientId, [...(byMember.get(r.recipientId) ?? []), r]);
  const memberIds = [...byMember.keys()];

  const optedOut = await emailOptOuts(memberIds);
  const addresses = new Map<string, string>();
  const emailRows = await db
    .select({ memberId: memberEmails.memberId, email: memberEmails.email, isPrimary: memberEmails.isPrimary })
    .from(memberEmails)
    .where(inArray(memberEmails.memberId, memberIds))
    .orderBy(asc(memberEmails.createdAt));
  for (const e of emailRows)
    if (e.isPrimary || !addresses.has(e.memberId)) addresses.set(e.memberId, e.email);
  const alreadyRan = new Set(
    (
      await db
        .select({ memberId: digestRuns.memberId })
        .from(digestRuns)
        .where(and(eq(digestRuns.runDate, runDate), inArray(digestRuns.memberId, memberIds)))
    ).map((r) => r.memberId),
  );

  let sent = 0;
  let sendFailures = 0;
  let skipped = 0;
  let alreadySent = 0;
  for (const [memberId, list] of byMember) {
    if (alreadyRan.has(memberId)) {
      alreadySent++;
      continue;
    }
    const items = list.filter((n) => {
      const category = NOTIFICATION_TYPES[n.type as NotificationType]?.category;
      return category !== undefined && !optedOut.has(`${memberId}:${category}`);
    });
    const to = addresses.get(memberId);
    if (items.length === 0 || !to) continue;

    const claimed = await db
      .insert(digestRuns)
      .values({ memberId, runDate, sentAt: now })
      .onConflictDoNothing()
      .returning({ memberId: digestRuns.memberId });
    if (claimed.length === 0) {
      alreadySent++;
      continue;
    }

    const shown: DigestItem[] = items
      .slice(0, MAX_ITEMS)
      .map((n) => ({ title: n.title, body: n.body, link: n.link }));
    if (items.length > MAX_ITEMS)
      shown.push({ title: `And ${items.length - MAX_ITEMS} more in the app`, link: "/notifications" });
    const { html, text } = await renderDigestEmail(firstName(list[0]!.name), shown, appUrl());
    const result = await sendEmail({ to, subject: digestSubject(items.length), html, text });
    if (result === "sent") {
      await db
        .update(notifications)
        .set({ emailedAt: now })
        .where(
          inArray(
            notifications.id,
            items.map((i) => i.id),
          ),
        );
      sent++;
    } else {
      await db
        .delete(digestRuns)
        .where(and(eq(digestRuns.memberId, memberId), eq(digestRuns.runDate, runDate)));
      if (result === "failed") sendFailures++;
      else skipped++;
    }
  }
  return { sent, sendFailures, skipped, alreadySent, members: byMember.size };
}
