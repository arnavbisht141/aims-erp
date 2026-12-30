import "server-only";
import { eq } from "drizzle-orm";
import type { Queryable } from "@/server/db";
import { badges, memberBadges } from "@/server/db/schema";
import { notify } from "./notify";

import { BADGE_CATALOG_DATA, type BadgeKey } from "./badge-catalog";

export const BADGE_CATALOG = BADGE_CATALOG_DATA;
export type { BadgeKey };

/**
 * Idempotent award (unique on member + badge + level). Returns true only when newly awarded, and
 * only then notifies, so the celebration happens once.
 */
export async function awardBadge(
  q: Queryable,
  input: {
    memberId: string;
    badgeKey: BadgeKey | string;
    level?: number;
    awardedBy?: string | null;
    message?: string | null;
  },
  afterCommit?: (fn: () => Promise<void>) => void,
): Promise<boolean> {
  const rows = await q
    .insert(memberBadges)
    .values({
      memberId: input.memberId,
      badgeKey: input.badgeKey,
      level: input.level ?? 0,
      awardedBy: input.awardedBy ?? null,
      message: input.message ?? null,
    })
    .onConflictDoNothing()
    .returning({ id: memberBadges.id });
  if (rows.length === 0) return false;
  // Council-made shout-out badges live only in the table, so fall back to it for the name.
  const def =
    BADGE_CATALOG.find((b) => b.key === input.badgeKey) ??
    (
      await q
        .select({ name: badges.name, description: badges.description })
        .from(badges)
        .where(eq(badges.key, input.badgeKey))
        .limit(1)
    )[0];
  const name = def ? (input.level ? `${def.name} · ${input.level}` : def.name) : "a badge";
  await notify(
    q,
    {
      recipients: [input.memberId],
      type: "badge.earned",
      title: `You earned ${name}`,
      body: input.message ?? def?.description ?? null,
      link: `/people/${input.memberId}`,
      actorId: input.awardedBy ?? null,
    },
    afterCommit,
  );
  return true;
}

/**
 * Make sure every starter badge exists (the seed does this in dev; production gets it from the first
 * cron run). ON CONFLICT DO NOTHING keeps any edits the council made to names or descriptions.
 */
export async function ensureBadgeCatalog(q: Queryable): Promise<void> {
  await q
    .insert(badges)
    .values(BADGE_CATALOG.map((b) => ({ ...b, rule: b.rule as Record<string, unknown> | null })))
    .onConflictDoNothing();
}
