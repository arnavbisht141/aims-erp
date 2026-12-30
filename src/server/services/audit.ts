import "server-only";
import type { Queryable } from "@/server/db";
import { auditLog } from "@/server/db/schema";

/**
 * Append-only audit entry (docs/03 §7.5). Call it inside the same transaction as the change so the
 * log and the data can never disagree. `actorId` null = the system (cron, migration).
 */
export async function audit(
  q: Queryable,
  actorId: string | null,
  action: string,
  entityType: string,
  entityId: string | null,
  change: { before?: unknown; after?: unknown } = {},
): Promise<void> {
  await q.insert(auditLog).values({
    actorMemberId: actorId,
    action,
    entityType,
    entityId,
    before: change.before ?? null,
    after: change.after ?? null,
  });
}
