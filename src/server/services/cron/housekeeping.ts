import "server-only";
import { and, eq, gt, isNotNull, isNull, lt, lte, ne } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { formatDate, istDateString, relativeDays } from "@/lib/dates";
import { academicYearEnd, nextRolloverDate, resolveTier } from "@/server/authz/tier";
import { loadSettings } from "@/server/data/settings";
import { db } from "@/server/db";
import {
  collabPosts,
  digestRuns,
  memberRoles,
  members,
  notifications,
  roleDefinitions,
  sentReminders,
} from "@/server/db/schema";
import { audit } from "@/server/services/audit";
import { notify } from "@/server/services/notify";
import { DAY_MS, claimReminders, type JobCounts } from "./shared";

/** Notifications are kept 90 days [Proposed, docs/modules/10]. */
export const NOTIFICATION_RETENTION_DAYS = 90;

/** Collab posts close themselves when they expire (docs/modules/03). */
export async function closeExpiredCollabPosts(now: Date): Promise<JobCounts> {
  const closed = await db
    .update(collabPosts)
    .set({ status: "closed" })
    .where(and(eq(collabPosts.status, "open"), lte(collabPosts.expiresAt, now)))
    .returning({ id: collabPosts.id });
  return { closed: closed.length };
}

/**
 * When gradYear < E the member has graduated: flip `active` → `alumni` and tell them (docs/03 §2.1).
 * Their tier is already Honorable because it is computed from the date; this keeps `status` honest.
 * Status changes are audited with the system as the actor (03 §7.5).
 */
export async function flipGraduatedToAlumni(now: Date): Promise<JobCounts> {
  const { rollover } = await loadSettings();
  const E = academicYearEnd(now, rollover);
  return db.transaction(async (tx) => {
    const flipped = await tx
      .update(members)
      .set({ status: "alumni" })
      .where(and(eq(members.status, "active"), lt(members.gradYear, E)))
      .returning({ id: members.id });
    for (const m of flipped) {
      await audit(tx, null, "member.alumni", "member", m.id, {
        before: { status: "active" },
        after: { status: "alumni" },
      });
    }
    await notify(tx, {
      recipients: flipped.map((m) => m.id),
      type: "role.changed",
      title: "You're an AIMS alum now 🎓",
      body: "Honorable access stays. If your DTU email is going away, ask a tech admin to add a personal Gmail so you can still sign in.",
      link: "/me",
    });
    return { flipped: flipped.length };
  });
}

/** Tell holders, and whoever granted them, that a role ends within a week (once per grant). */
export async function remindExpiringRoles(now: Date): Promise<JobCounts> {
  const holder = alias(members, "holder");
  const granter = alias(members, "granter");
  const rows = await db
    .select({
      grantId: memberRoles.id,
      roleKey: memberRoles.roleKey,
      label: roleDefinitions.label,
      expiresAt: memberRoles.expiresAt,
      holderId: memberRoles.memberId,
      holderName: holder.name,
      granterId: memberRoles.grantedBy,
      granterStatus: granter.status,
    })
    .from(memberRoles)
    .innerJoin(roleDefinitions, eq(roleDefinitions.key, memberRoles.roleKey))
    .innerJoin(holder, eq(holder.id, memberRoles.memberId))
    .leftJoin(granter, eq(granter.id, memberRoles.grantedBy))
    .where(
      and(
        isNull(memberRoles.revokedAt),
        isNotNull(memberRoles.expiresAt),
        gt(memberRoles.expiresAt, now),
        lte(memberRoles.expiresAt, new Date(now.getTime() + 7 * DAY_MS)),
        ne(holder.status, "inactive"),
      ),
    );

  let sent = 0;
  await db.transaction(async (tx) => {
    for (const r of rows) {
      if (!r.expiresAt) continue;
      const key = `role.expiring:${r.grantId}`;
      const when = relativeDays(r.expiresAt, now);
      const lastDay = formatDate(new Date(r.expiresAt.getTime() - 1));
      const entity = { type: "member_role", id: r.grantId };
      const [h] = await claimReminders(tx, [r.holderId], key, now);
      if (h) {
        await notify(tx, {
          recipients: [h],
          type: "role.changed",
          title: `Your ${r.label} role ends ${when}`,
          body: `Last day: ${lastDay}. Ask the council if you still need it.`,
          link: "/me",
          entity,
        });
        sent++;
      }
      if (r.granterId && r.granterId !== r.holderId && r.granterStatus && r.granterStatus !== "inactive") {
        const [g] = await claimReminders(tx, [r.granterId], key, now);
        if (g) {
          await notify(tx, {
            recipients: [g],
            type: "role.changed",
            title: `${r.holderName}'s ${r.label} role ends ${when}`,
            body: `Last day: ${lastDay}. Grant it again from Admin → Roles if they still need it.`,
            link: `/admin/roles/${r.roleKey}`,
            entity,
          });
          sent++;
        }
      }
    }
  });
  return { sent, expiring: rows.length };
}

/**
 * The week before the academic year rolls over [Open A11 default]: heads-up to council and tech
 * admins, and a nudge to graduating 4th years to add a personal email [Open A4 default].
 */
export async function rolloverHeadsUp(now: Date): Promise<JobCounts> {
  const { rollover } = await loadSettings();
  const next = nextRolloverDate(now, rollover);
  if (next.getTime() - now.getTime() > 7 * DAY_MS) return { sent: 0 };
  const E = academicYearEnd(now, rollover);
  const active = await db
    .select({
      id: members.id,
      gradYear: members.gradYear,
      tierOverride: members.tierOverride,
      tierOverrideUntil: members.tierOverrideUntil,
      isTechAdmin: members.isTechAdmin,
    })
    .from(members)
    .where(eq(members.status, "active"));
  const leaders = active
    .filter((m) => m.isTechAdmin || resolveTier(m, now, rollover) === "council")
    .map((m) => m.id);
  const graduating = active.filter((m) => m.gradYear === E).map((m) => m.id);
  const day = formatDate(next);
  const when = relativeDays(next, now);

  return db.transaction(async (tx) => {
    const l = await claimReminders(tx, leaders, `rollover.leaders:${E}`, now);
    await notify(tx, {
      recipients: l,
      type: "role.changed",
      title: `The academic year rolls over ${when}`,
      body: `On ${day} everyone moves up a year. Tiers update by themselves and default role grants end, so re-grant any roles people still need.`,
      link: "/admin/roles",
    });
    const g = await claimReminders(tx, graduating, `rollover.graduating:${E}`, now);
    await notify(tx, {
      recipients: g,
      type: "role.changed",
      title: "You graduate from AIMS soon",
      body: `From ${day} you're an alum with Honorable access. If your DTU email is going away, ask a tech admin to add a personal Gmail.`,
      link: "/me",
    });
    return { sent: l.length + g.length };
  });
}

/** Keep the tables small: notifications 90 days, reminder keys 180 days, digest runs 90 days. */
export async function pruneOldRows(now: Date): Promise<JobCounts> {
  const notificationCutoff = new Date(now.getTime() - NOTIFICATION_RETENTION_DAYS * DAY_MS);
  const deleted = await db
    .delete(notifications)
    .where(lt(notifications.createdAt, notificationCutoff))
    .returning({ id: notifications.id });
  const reminders = await db
    .delete(sentReminders)
    .where(lt(sentReminders.sentAt, new Date(now.getTime() - 180 * DAY_MS)))
    .returning({ key: sentReminders.key });
  const runs = await db
    .delete(digestRuns)
    .where(lt(digestRuns.runDate, istDateString(new Date(now.getTime() - 90 * DAY_MS))))
    .returning({ memberId: digestRuns.memberId });
  return { notifications: deleted.length, reminders: reminders.length, digestRuns: runs.length };
}
