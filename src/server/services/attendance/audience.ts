import "server-only";
import { and, eq, inArray, isNull, lte, or, gt } from "drizzle-orm";
import type { Audience } from "@/lib/audience";
import { resolveTier, yearOfStudy, type Rollover } from "@/server/authz/tier";
import type { Queryable } from "@/server/db";
import { meetCustomAudience, members, projectMembers } from "@/server/db/schema";

export type MeetAudienceInput = {
  id: string;
  audience: Audience;
  startsAt: Date;
  endsAt: Date;
};

/**
 * Who is *expected* at a meet (docs/modules/02 §1), resolved when attendance is finalised:
 * active members who were on the roster by the meet's end and still studying at its start. Alumni are
 * never expected; tiers and years are evaluated at the meet's own date, so old meets stay correct.
 */
export async function resolveExpectedAudience(
  q: Queryable,
  meet: MeetAudienceInput,
  rollover: Rollover,
): Promise<Set<string>> {
  const at = meet.startsAt;
  const roster = await q
    .select({
      id: members.id,
      gradYear: members.gradYear,
      tierOverride: members.tierOverride,
      tierOverrideUntil: members.tierOverrideUntil,
    })
    .from(members)
    .where(and(eq(members.status, "active"), lte(members.createdAt, meet.endsAt)));
  const eligible = roster.filter((m) => yearOfStudy(m.gradYear, at, rollover) !== null);
  const a = meet.audience;
  switch (a.kind) {
    case "all":
      return new Set(eligible.map((m) => m.id));
    case "tiers": {
      const tiers = new Set<string>(a.tiers);
      return new Set(eligible.filter((m) => tiers.has(resolveTier(m, at, rollover))).map((m) => m.id));
    }
    case "years": {
      const years = new Set(a.years);
      return new Set(
        eligible.filter((m) => years.has(yearOfStudy(m.gradYear, at, rollover) ?? -1)).map((m) => m.id),
      );
    }
    case "project": {
      const team = await q
        .select({ id: projectMembers.memberId })
        .from(projectMembers)
        .where(
          and(
            eq(projectMembers.projectId, a.projectId),
            lte(projectMembers.joinedAt, meet.endsAt),
            or(isNull(projectMembers.leftAt), gt(projectMembers.leftAt, meet.startsAt)),
          ),
        );
      const ids = new Set(team.map((t) => t.id));
      return new Set(eligible.filter((m) => ids.has(m.id)).map((m) => m.id));
    }
    case "custom": {
      const listed = await q
        .select({ id: meetCustomAudience.memberId })
        .from(meetCustomAudience)
        .where(eq(meetCustomAudience.meetId, meet.id));
      const ids = new Set(listed.map((l) => l.id));
      return new Set(eligible.filter((m) => ids.has(m.id)).map((m) => m.id));
    }
  }
}

export async function customAudienceFor(
  q: Queryable,
  meetIds: string[],
  memberId: string,
): Promise<Set<string>> {
  if (meetIds.length === 0) return new Set();
  const rows = await q
    .select({ meetId: meetCustomAudience.meetId })
    .from(meetCustomAudience)
    .where(and(eq(meetCustomAudience.memberId, memberId), inArray(meetCustomAudience.meetId, meetIds)));
  return new Set(rows.map((r) => r.meetId));
}

export async function activeProjectIdsFor(q: Queryable, memberId: string): Promise<Set<string>> {
  const rows = await q
    .select({ projectId: projectMembers.projectId })
    .from(projectMembers)
    .where(and(eq(projectMembers.memberId, memberId), isNull(projectMembers.leftAt)));
  return new Set(rows.map((r) => r.projectId));
}
