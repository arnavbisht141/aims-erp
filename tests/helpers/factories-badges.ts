import { db } from "@/server/db";
import { badges } from "@/server/db/schema";
import { BADGE_CATALOG } from "@/server/services/badges";

export async function seedBadges() {
  await db
    .insert(badges)
    .values(BADGE_CATALOG.map((b) => ({ ...b, rule: b.rule as Record<string, unknown> | null })))
    .onConflictDoNothing();
}
