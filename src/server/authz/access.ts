import type { Tier } from "@/lib/tiers";
import { ForbiddenError } from "@/server/errors";
import { ADMIN_ONLY, PERMISSIONS, TIER_GRANTS, isPermission, type Permission } from "./permissions";
import { resolveTier, yearOfStudy, type Rollover } from "./tier";

/** The signed-in person making this request, with resolved tier and permissions (docs/03 §8). */
export type Viewer = {
  userId: string;
  memberId: string;
  name: string;
  avatarUrl: string | null;
  tier: Tier;
  yearOfStudy: number | null;
  isTechAdmin: boolean;
  status: "active" | "alumni";
  onboarded: boolean;
  permissions: ReadonlySet<Permission>;
  roleKeys: string[];
};

export type ViewerMember = {
  id: string;
  name: string;
  avatarUrl: string | null;
  gradYear: number;
  status: "active" | "alumni" | "inactive";
  isTechAdmin: boolean;
  tierOverride: Tier | null;
  tierOverrideUntil: Date | null;
  onboardedAt: Date | null;
};

export type ViewerGrant = {
  roleKey: string;
  expiresAt: Date | null;
  revokedAt: Date | null;
  permissions: readonly string[];
};

/**
 * Viewer permissions = TIER_GRANTS[tier] ∪ permissions of every active specific role
 *                    ∪ (isTechAdmin ? ALL : ∅)
 * Pure, so it is unit-tested directly. Returns null for inactive members (they can't sign in).
 */
export function buildViewer(
  userId: string,
  member: ViewerMember,
  grants: readonly ViewerGrant[],
  now: Date,
  rollover: Rollover,
): Viewer | null {
  if (member.status === "inactive") return null;
  const tier = resolveTier(member, now, rollover);
  const perms = new Set<Permission>(TIER_GRANTS[tier]);
  const roleKeys: string[] = [];
  for (const g of grants) {
    if (g.revokedAt) continue;
    if (g.expiresAt && g.expiresAt.getTime() <= now.getTime()) continue;
    roleKeys.push(g.roleKey);
    for (const p of g.permissions) if (isPermission(p)) perms.add(p);
  }
  if (member.isTechAdmin) for (const p of PERMISSIONS) perms.add(p);
  const yos = yearOfStudy(member.gradYear, now, rollover);
  return {
    userId,
    memberId: member.id,
    name: member.name,
    avatarUrl: member.avatarUrl,
    tier,
    yearOfStudy: yos,
    isTechAdmin: member.isTechAdmin,
    status: yos === null ? "alumni" : member.status === "alumni" ? "alumni" : "active",
    onboarded: member.onboardedAt !== null,
    permissions: perms,
    roleKeys,
  };
}

export function can(v: Viewer, p: Permission): boolean {
  return v.isTechAdmin || v.permissions.has(p);
}

export function canAny(v: Viewer, ps: readonly Permission[]): boolean {
  return ps.some((p) => can(v, p));
}

export function assertCan(v: Viewer, p: Permission, message?: string): void {
  if (!can(v, p)) throw new ForbiddenError(message);
}

/* ---------- Escalation invariants (docs/03 §7) ---------- */

/** A non-tech-admin may only define a role whose permissions they hold themselves, and never admin-only ones. */
export function canDefineRole(v: Viewer, permissions: readonly string[]): boolean {
  if (v.isTechAdmin) return permissions.every(isPermission);
  if (!can(v, "roles.define")) return false;
  return permissions.every((p) => isPermission(p) && !ADMIN_ONLY.includes(p) && v.permissions.has(p));
}

/** Granting or revoking a role requires holding every permission in it. */
export function canGrantRole(v: Viewer, rolePermissions: readonly string[]): boolean {
  if (v.isTechAdmin) return true;
  if (!can(v, "roles.grant")) return false;
  return rolePermissions.every((p) => isPermission(p) && !ADMIN_ONLY.includes(p) && v.permissions.has(p));
}

/** Plain list for the client, which uses it only to decide what to show. The server re-checks everything. */
export function clientPermissions(v: Viewer): Permission[] {
  return v.isTechAdmin ? [...PERMISSIONS] : [...v.permissions];
}
