import "server-only";
import { ne, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { Audience } from "@/lib/audience";
import type { Viewer } from "@/server/authz/access";
import { resolveTier, yearOfStudy } from "@/server/authz/tier";
import type { Queryable } from "@/server/db";
import { members } from "@/server/db/schema";
import { loadSettings } from "./settings";

/**
 * Does an announcement/poll audience include this viewer? (Meets have their own richer rule in
 * meets.ts.) Council, honorable and the tech admin can always see society-wide content.
 */
export function audienceIncludes(v: Viewer, a: Audience, opts: { seniorsSeeAll?: boolean } = {}): boolean {
  if (a.kind === "all") return true;
  if (v.isTechAdmin) return true;
  if (opts.seniorsSeeAll !== false && (v.tier === "council" || v.tier === "honorable")) return true;
  switch (a.kind) {
    case "tiers":
      return a.tiers.includes(v.tier);
    case "years":
      return v.yearOfStudy !== null && a.years.includes(v.yearOfStudy);
    default:
      return false;
  }
}

/**
 * SQL twin of `audienceIncludes` for list queries over a jsonb audience column, so filtering and
 * paging happen in Postgres. Kept next to the JS version; tests assert they agree.
 */
export function audienceVisibleSql(col: AnyPgColumn, v: Viewer): SQL {
  if (v.isTechAdmin || v.tier === "council" || v.tier === "honorable") return sql`true`;
  const parts: SQL[] = [
    sql`${col}->>'kind' = 'all'`,
    sql`(${col}->>'kind' = 'tiers' and ${col}->'tiers' @> ${JSON.stringify([v.tier])}::jsonb)`,
  ];
  if (v.yearOfStudy !== null) {
    parts.push(
      sql`(${col}->>'kind' = 'years' and ${col}->'years' @> ${JSON.stringify([v.yearOfStudy])}::jsonb)`,
    );
  }
  return sql`(${sql.join(parts, sql` or `)})`;
}

/**
 * Strict membership: is this person actually *in* the audience (may vote, gets notified)? Unlike
 * visibility, seniors and the tech admin aren't added. "All" means all active members; alumni are
 * included only when `includeAlumni` (announcements) or when a tier audience names Honorable.
 */
export function inAudience(
  v: Pick<Viewer, "tier" | "yearOfStudy" | "status">,
  a: Audience,
  opts: { includeAlumni: boolean },
): boolean {
  switch (a.kind) {
    case "all":
      return opts.includeAlumni || v.status === "active";
    case "tiers":
      return a.tiers.includes(v.tier);
    case "years":
      return v.yearOfStudy !== null && a.years.includes(v.yearOfStudy);
    default:
      return false;
  }
}

/** Member ids strictly in an audience (notification recipients, "31 of 180 voted"). Inactive members never count. */
export async function audienceMemberIds(
  q: Queryable,
  a: Audience,
  now: Date,
  opts: { includeAlumni: boolean },
): Promise<string[]> {
  const { rollover } = await loadSettings(q);
  const rows = await q
    .select({
      id: members.id,
      gradYear: members.gradYear,
      status: members.status,
      tierOverride: members.tierOverride,
      tierOverrideUntil: members.tierOverrideUntil,
    })
    .from(members)
    .where(ne(members.status, "inactive"));
  return rows
    .filter((m) => {
      const yos = yearOfStudy(m.gradYear, now, rollover);
      const status = yos === null || m.status === "alumni" ? ("alumni" as const) : ("active" as const);
      return inAudience({ tier: resolveTier(m, now, rollover), yearOfStudy: yos, status }, a, opts);
    })
    .map((m) => m.id);
}

/** Polls: visible to their audience (seniors see all) and to their creator. */
export function isPollVisible(v: Viewer, p: { audience: Audience; createdBy: string | null }): boolean {
  return p.createdBy === v.memberId || audienceIncludes(v, p.audience);
}

/** Announcements: visible to their audience (seniors see all) and to their author. */
export function isAnnouncementVisible(
  v: Viewer,
  a: { audience: Audience; authorId: string | null },
): boolean {
  return a.authorId === v.memberId || audienceIncludes(v, a.audience);
}
