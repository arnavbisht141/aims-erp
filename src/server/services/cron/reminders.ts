import "server-only";
import { and, eq, gt, isNotNull, isNull, lte, ne } from "drizzle-orm";
import { formatDateTime, relativeDays } from "@/lib/dates";
import { db } from "@/server/db";
import { members, opportunities, opportunityApplications, opportunitySaves } from "@/server/db/schema";
import { notify } from "@/server/services/notify";
import { DAY_MS, calendarDaysUntil, claimReminders, type JobCounts } from "./shared";

type Stage = "3d" | "1d";

/** Which reminder a saved opportunity is due for: "3d" two or three days out, "1d" on the last day or the day before. */
export function reminderStage(deadline: Date, now: Date): Stage | null {
  if (deadline.getTime() <= now.getTime()) return null;
  const days = calendarDaysUntil(deadline, now);
  if (days <= 1) return "1d";
  if (days <= 3) return "3d";
  return null;
}

/**
 * "Saved opportunity closing in 3 days / 1 day" (docs/modules/10 §1). Each member gets each stage
 * once per opportunity (sent_reminders), and nobody is nagged about something they already applied to.
 * In-app now; the email goes out in today's digest, which runs after this job.
 */
export async function sendOpportunityReminders(now: Date): Promise<JobCounts> {
  const rows = await db
    .select({
      memberId: opportunitySaves.memberId,
      opportunityId: opportunities.id,
      title: opportunities.title,
      organisation: opportunities.organisation,
      deadline: opportunities.deadline,
      applicationStatus: opportunityApplications.status,
    })
    .from(opportunitySaves)
    .innerJoin(opportunities, eq(opportunities.id, opportunitySaves.opportunityId))
    .innerJoin(members, eq(members.id, opportunitySaves.memberId))
    .leftJoin(
      opportunityApplications,
      and(
        eq(opportunityApplications.opportunityId, opportunitySaves.opportunityId),
        eq(opportunityApplications.memberId, opportunitySaves.memberId),
      ),
    )
    .where(
      and(
        isNull(opportunities.hiddenAt),
        isNotNull(opportunities.deadline),
        gt(opportunities.deadline, now),
        lte(opportunities.deadline, new Date(now.getTime() + 4 * DAY_MS)),
        ne(members.status, "inactive"),
      ),
    );

  const groups = new Map<
    string,
    { stage: Stage; id: string; title: string; organisation: string; deadline: Date; recipients: string[] }
  >();
  for (const r of rows) {
    if (!r.deadline) continue;
    if (r.applicationStatus && r.applicationStatus !== "withdrawn") continue;
    const stage = reminderStage(r.deadline, now);
    if (!stage) continue;
    const key = `${r.opportunityId}:${stage}`;
    const g = groups.get(key) ?? {
      stage,
      id: r.opportunityId,
      title: r.title,
      organisation: r.organisation,
      deadline: r.deadline,
      recipients: [],
    };
    g.recipients.push(r.memberId);
    groups.set(key, g);
  }

  let sent = 0;
  await db.transaction(async (tx) => {
    for (const g of groups.values()) {
      const fresh = await claimReminders(tx, g.recipients, `opportunity.closing:${g.stage}:${g.id}`, now);
      if (fresh.length === 0) continue;
      await notify(tx, {
        recipients: fresh,
        type: "opportunity.closing",
        title: `${g.title} closes ${relativeDays(g.deadline, now)}`,
        body: `${g.organisation} · ${formatDateTime(g.deadline)}`,
        link: `/opportunities/${g.id}`,
        entity: { type: "opportunity", id: g.id },
      });
      sent += fresh.length;
    }
  });
  return { sent, saved: rows.length };
}
