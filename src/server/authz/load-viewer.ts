import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { memberRoles, members, roleDefinitions } from "@/server/db/schema";
import { loadSettings } from "@/server/data/settings";
import { buildViewer, type Viewer } from "./access";

/** Resolve a member to a Viewer. Used by getViewer(), the dev login, scripts and tests. */
export async function loadViewerForMember(
  userId: string,
  memberId: string,
  now = new Date(),
): Promise<Viewer | null> {
  const [member] = await db
    .select({
      id: members.id,
      name: members.name,
      avatarUrl: members.avatarUrl,
      gradYear: members.gradYear,
      status: members.status,
      isTechAdmin: members.isTechAdmin,
      tierOverride: members.tierOverride,
      tierOverrideUntil: members.tierOverrideUntil,
      onboardedAt: members.onboardedAt,
    })
    .from(members)
    .where(eq(members.id, memberId))
    .limit(1);
  if (!member) return null;
  const grants = await db
    .select({
      roleKey: memberRoles.roleKey,
      expiresAt: memberRoles.expiresAt,
      revokedAt: memberRoles.revokedAt,
      permissions: roleDefinitions.permissions,
    })
    .from(memberRoles)
    .innerJoin(roleDefinitions, eq(roleDefinitions.key, memberRoles.roleKey))
    .where(and(eq(memberRoles.memberId, memberId), isNull(memberRoles.revokedAt)));
  const s = await loadSettings();
  return buildViewer(userId, member, grants, now, s.rollover);
}
