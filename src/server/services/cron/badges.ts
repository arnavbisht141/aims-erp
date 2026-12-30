import "server-only";
import { and, count, countDistinct, eq, inArray, isNotNull, isNull, ne } from "drizzle-orm";
import { db } from "@/server/db";
import {
  attendanceRecords,
  badges,
  joinRequests,
  memberBadges,
  meets,
  members,
  opportunities,
  opportunityApplications,
  projectMembers,
  projects,
  resources,
  volunteerSignups,
} from "@/server/db/schema";
import { BADGE_CATALOG_DATA } from "@/server/services/badge-catalog";
import { awardBadge, ensureBadgeCatalog } from "@/server/services/badges";
import { logError } from "@/server/services/log";
import type { JobCounts } from "./shared";

/**
 * Nightly badge reconciliation (docs/modules/10 §2). Modules award badges right after the triggering
 * mutation; this catches anything they missed (imports, edits, earlier bugs). Awarding is idempotent,
 * so running it twice never doubles a badge, and it never takes a badge away.
 */

type Candidate = { memberId: string; level: number };
type Rule = { badge: string; find: () => Promise<Candidate[]> };

function ruleValue(key: string, field: "count"): number {
  const def = BADGE_CATALOG_DATA.find((b) => b.key === key);
  const rule = def?.rule as Record<string, unknown> | null | undefined;
  const v = rule?.[field];
  return typeof v === "number" ? v : 1;
}

export const SHOWED_UP_LEVELS = [5, 10, 25, 50] as const;

/** The highest Showed Up level reached by a lifetime count of meets attended (never streaks). */
export function showedUpLevel(attended: number): number {
  let level = 0;
  for (const l of SHOWED_UP_LEVELS) if (attended >= l) level = l;
  return level;
}

const single = (ids: (string | null)[]): Candidate[] =>
  [...new Set(ids.filter((id): id is string => Boolean(id)))].map((memberId) => ({ memberId, level: 0 }));

async function completedProjectCounts(roles: ("lead" | "member" | "mentor")[]) {
  return db
    .select({ memberId: projectMembers.memberId, n: countDistinct(projectMembers.projectId) })
    .from(projectMembers)
    .innerJoin(projects, eq(projects.id, projectMembers.projectId))
    .where(
      and(
        eq(projects.status, "completed"),
        inArray(projectMembers.role, roles),
        isNull(projectMembers.leftAt),
      ),
    )
    .groupBy(projectMembers.memberId);
}

async function selectedApplicants(types: ("internship" | "job" | "hackathon" | "competition")[]) {
  // Only outcomes the member chose to share: a badge on a profile must not leak a private result (03 §5.6).
  const rows = await db
    .select({ memberId: opportunityApplications.memberId })
    .from(opportunityApplications)
    .innerJoin(opportunities, eq(opportunities.id, opportunityApplications.opportunityId))
    .where(
      and(
        eq(opportunityApplications.status, "selected"),
        eq(opportunityApplications.sharePublicly, true),
        inArray(opportunities.type, types),
      ),
    );
  return single(rows.map((r) => r.memberId));
}

export const BADGE_RULES: Rule[] = [
  {
    badge: "first_steps",
    find: async () =>
      single(
        (await db.select({ id: members.id }).from(members).where(isNotNull(members.onboardedAt))).map(
          (r) => r.id,
        ),
      ),
  },
  {
    badge: "showed_up",
    find: async () => {
      const rows = await db
        .select({ memberId: attendanceRecords.memberId, n: count() })
        .from(attendanceRecords)
        .innerJoin(meets, eq(meets.id, attendanceRecords.meetId))
        .where(
          and(
            eq(attendanceRecords.status, "present"),
            eq(meets.countsTowardStats, true),
            ne(meets.status, "cancelled"),
          ),
        )
        .groupBy(attendanceRecords.memberId);
      return rows
        .map((r) => ({ memberId: r.memberId, level: showedUpLevel(r.n) }))
        .filter((c) => c.level > 0);
    },
  },
  {
    badge: "shipped_it",
    find: async () => single((await completedProjectCounts(["lead", "member"])).map((r) => r.memberId)),
  },
  {
    badge: "builder",
    find: async () =>
      single(
        (await completedProjectCounts(["lead", "member"]))
          .filter((r) => r.n >= ruleValue("builder", "count"))
          .map((r) => r.memberId),
      ),
  },
  {
    badge: "mentor",
    find: async () => single((await completedProjectCounts(["mentor"])).map((r) => r.memberId)),
  },
  {
    badge: "curator",
    find: async () => {
      const rows = await db
        .select({ memberId: resources.submittedBy, n: count() })
        .from(resources)
        .where(and(eq(resources.reviewStatus, "published"), isNotNull(resources.submittedBy)))
        .groupBy(resources.submittedBy);
      return single(rows.filter((r) => r.n >= ruleValue("curator", "count")).map((r) => r.memberId));
    },
  },
  {
    badge: "scout",
    find: async () => {
      const rows = await db
        .select({ memberId: opportunities.postedBy, n: count() })
        .from(opportunities)
        .where(and(isNull(opportunities.hiddenAt), isNotNull(opportunities.postedBy)))
        .groupBy(opportunities.postedBy);
      return single(rows.filter((r) => r.n >= ruleValue("scout", "count")).map((r) => r.memberId));
    },
  },
  {
    badge: "team_player",
    find: async () => {
      const rows = await db
        .select({ memberId: joinRequests.memberId, n: countDistinct(joinRequests.projectId) })
        .from(joinRequests)
        .where(eq(joinRequests.status, "accepted"))
        .groupBy(joinRequests.memberId);
      return single(rows.filter((r) => r.n >= ruleValue("team_player", "count")).map((r) => r.memberId));
    },
  },
  {
    badge: "volunteer",
    find: async () =>
      single(
        (await db.selectDistinct({ memberId: volunteerSignups.memberId }).from(volunteerSignups)).map(
          (r) => r.memberId,
        ),
      ),
  },
  { badge: "got_the_internship", find: () => selectedApplicants(["internship", "job"]) },
  { badge: "hackathon_winner", find: () => selectedApplicants(["hackathon", "competition"]) },
];

export async function reconcileBadges(_now: Date): Promise<JobCounts> {
  await ensureBadgeCatalog(db);
  const activeBadges = new Set(
    (await db.select({ key: badges.key }).from(badges).where(eq(badges.isActive, true))).map((b) => b.key),
  );
  const eligible = new Set(
    (await db.select({ id: members.id }).from(members).where(ne(members.status, "inactive"))).map(
      (m) => m.id,
    ),
  );
  const held = await db
    .select({ memberId: memberBadges.memberId, badgeKey: memberBadges.badgeKey, level: memberBadges.level })
    .from(memberBadges);
  const best = new Map<string, number>();
  for (const h of held) {
    const k = `${h.memberId}:${h.badgeKey}`;
    best.set(k, Math.max(best.get(k) ?? -1, h.level));
  }

  const result: JobCounts = {};
  const failed: string[] = [];
  let awarded = 0;
  for (const rule of BADGE_RULES) {
    if (!activeBadges.has(rule.badge)) continue;
    try {
      const todo = (await rule.find()).filter((c) => {
        if (!eligible.has(c.memberId)) return false;
        const current = best.get(`${c.memberId}:${rule.badge}`);
        // Levelled badges: award only a level above the best one held, never the lower rungs again.
        return current === undefined || c.level > current;
      });
      let n = 0;
      if (todo.length) {
        await db.transaction(async (tx) => {
          for (const c of todo)
            if (await awardBadge(tx, { memberId: c.memberId, badgeKey: rule.badge, level: c.level })) n++;
        });
      }
      result[rule.badge] = n;
      awarded += n;
    } catch (err) {
      logError(`cron.badges.${rule.badge}`, err);
      failed.push(rule.badge);
    }
  }
  result.awarded = awarded;
  if (failed.length) result.failed = failed.join(", ");
  return result;
}
