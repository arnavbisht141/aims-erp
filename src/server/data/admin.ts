import "server-only";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { istMidnight, istParts } from "@/lib/dates";
import type { HandoverItemId, Settings } from "@/lib/settings";
import type { Tier } from "@/lib/tiers";
import { assertCan, can, canAny, canDefineRole, canGrantRole, type Viewer } from "@/server/authz/access";
import { ADMIN_ONLY, isPermission, type Permission } from "@/server/authz/permissions";
import { academicYearEnd, deriveTier, nextRolloverDate, resolveTier, yearOfStudy } from "@/server/authz/tier";
import { db } from "@/server/db";
import {
  accessRequests,
  attendanceRecords,
  auditLog,
  badges,
  memberBadges,
  memberEmails,
  memberImports,
  memberRoles,
  members,
  meets,
  opportunities,
  opportunityApplications,
  projects,
  roleDefinitions,
  session,
  settings,
  user,
} from "@/server/db/schema";
import { ForbiddenError } from "@/server/errors";
import { loadSettings } from "./settings";

/**
 * Admin console DAL (docs/modules/11, docs/03 §5.9). Each function checks its own permission and
 * throws ForbiddenError otherwise; pages check first and render <NotForYou> so nobody sees a crash.
 */

function assertAny(v: Viewer, perms: Permission[]): void {
  if (!canAny(v, perms)) throw new ForbiddenError();
}

const DAY = 86_400_000;
const isActiveGrant = (now: Date) =>
  and(isNull(memberRoles.revokedAt), or(isNull(memberRoles.expiresAt), gt(memberRoles.expiresAt, now)));

/* ---------------- Home and index ---------------- */

/** Home's "Run the society" line for tech admins. Null when the viewer can't act on access requests. */
export async function getAdminHomeCounts(viewer: Viewer): Promise<{ accessRequests: number } | null> {
  if (!can(viewer, "members.manage")) return null;
  const [r] = await db
    .select({ n: count() })
    .from(accessRequests)
    .where(eq(accessRequests.status, "pending"));
  return { accessRequests: r?.n ?? 0 };
}

/** Small counts for the /admin index, only for sections the viewer can open. */
export async function getAdminIndexCounts(viewer: Viewer): Promise<Partial<Record<string, number>>> {
  const now = new Date();
  const out: Partial<Record<string, number>> = {};
  const jobs: Promise<void>[] = [];
  if (can(viewer, "members.manage")) {
    jobs.push(
      db
        .select({ n: count() })
        .from(accessRequests)
        .where(eq(accessRequests.status, "pending"))
        .then(([r]) => void (out.access = r?.n ?? 0)),
    );
  }
  if (canAny(viewer, ["roles.grant", "roles.define"])) {
    jobs.push(
      db
        .select({ n: count() })
        .from(memberRoles)
        .where(
          and(
            isNull(memberRoles.revokedAt),
            gt(memberRoles.expiresAt, now),
            lte(memberRoles.expiresAt, new Date(now.getTime() + 14 * DAY)),
          ),
        )
        .then(([r]) => void (out.roles = r?.n ?? 0)),
    );
  }
  await Promise.all(jobs);
  return out;
}

/* ---------------- Members and allowlist ---------------- */

export type AdminMemberRow = {
  id: string;
  name: string;
  avatarUrl: string | null;
  email: string | null;
  emailCount: number;
  gradYear: number;
  rollNo: string | null;
  title: string | null;
  tier: Tier;
  yearOfStudy: number | null;
  status: "active" | "alumni" | "inactive";
  isTechAdmin: boolean;
  hasOverride: boolean;
  lastSeenAt: Date | null;
};

export async function listAdminMembers(
  viewer: Viewer,
  filters: { q?: string; status?: "active" | "alumni" | "inactive" } = {},
): Promise<AdminMemberRow[]> {
  assertCan(viewer, "members.manage");
  const { rollover } = await loadSettings();
  const now = new Date();
  const where: SQL[] = [];
  if (filters.status) where.push(eq(members.status, filters.status));
  if (filters.q) {
    const like = `%${filters.q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    where.push(
      or(
        ilike(members.name, like),
        ilike(members.rollNo, like),
        sql`exists (select 1 from ${memberEmails} where ${memberEmails.memberId} = ${members.id} and ${memberEmails.email} ilike ${like})`,
      )!,
    );
  }
  const rows = await db
    .select()
    .from(members)
    .where(where.length ? and(...where) : undefined)
    .orderBy(asc(members.name));
  const emails = rows.length
    ? await db
        .select({
          memberId: memberEmails.memberId,
          email: memberEmails.email,
          isPrimary: memberEmails.isPrimary,
        })
        .from(memberEmails)
        .where(
          inArray(
            memberEmails.memberId,
            rows.map((r) => r.id),
          ),
        )
        .orderBy(asc(memberEmails.createdAt))
    : [];
  const byMember = new Map<string, { primary: string | null; n: number }>();
  for (const e of emails) {
    const cur = byMember.get(e.memberId) ?? { primary: null, n: 0 };
    cur.n++;
    if (e.isPrimary || !cur.primary) cur.primary = e.email;
    byMember.set(e.memberId, cur);
  }
  return rows.map((m) => ({
    id: m.id,
    name: m.name,
    avatarUrl: m.avatarUrl,
    email: byMember.get(m.id)?.primary ?? null,
    emailCount: byMember.get(m.id)?.n ?? 0,
    gradYear: m.gradYear,
    rollNo: m.rollNo,
    title: m.title,
    tier: resolveTier(m, now, rollover),
    yearOfStudy: yearOfStudy(m.gradYear, now, rollover),
    status: m.status,
    isTechAdmin: m.isTechAdmin,
    hasOverride: Boolean(m.tierOverride && (!m.tierOverrideUntil || m.tierOverrideUntil > now)),
    lastSeenAt: m.lastSeenAt,
  }));
}

export type AdminMemberDetail = {
  id: string;
  name: string;
  avatarUrl: string | null;
  gradYear: number;
  rollNo: string | null;
  phone: string | null;
  title: string | null;
  status: "active" | "alumni" | "inactive";
  isTechAdmin: boolean;
  tier: Tier;
  derivedTier: Tier;
  yearOfStudy: number | null;
  tierOverride: Tier | null;
  tierOverrideReason: string | null;
  tierOverrideUntil: Date | null;
  overrideActive: boolean;
  onboarded: boolean;
  lastSeenAt: Date | null;
  createdAt: Date;
  emails: { email: string; isPrimary: boolean }[];
  logins: number;
  activeSessions: number;
  roles: {
    grantId: string;
    key: string;
    label: string;
    expiresAt: Date | null;
    grantedByName: string | null;
  }[];
  history: { id: string; action: string; actorName: string | null; createdAt: Date }[];
};

export async function getAdminMember(viewer: Viewer, memberId: string): Promise<AdminMemberDetail | null> {
  assertAny(viewer, ["members.manage", "tier.override", "techadmin.manage"]);
  const [m] = await db.select().from(members).where(eq(members.id, memberId)).limit(1);
  if (!m) return null;
  const { rollover } = await loadSettings();
  const now = new Date();
  const granter = alias(members, "granter");
  const actor = alias(members, "actor");
  const [emails, [logins], [sessions], roles, history] = await Promise.all([
    db
      .select({ email: memberEmails.email, isPrimary: memberEmails.isPrimary })
      .from(memberEmails)
      .where(eq(memberEmails.memberId, m.id))
      .orderBy(desc(memberEmails.isPrimary), asc(memberEmails.createdAt)),
    db.select({ n: count() }).from(user).where(eq(user.memberId, m.id)),
    db
      .select({ n: count() })
      .from(session)
      .innerJoin(user, eq(user.id, session.userId))
      .where(and(eq(user.memberId, m.id), gt(session.expiresAt, now))),
    db
      .select({
        grantId: memberRoles.id,
        key: memberRoles.roleKey,
        label: roleDefinitions.label,
        expiresAt: memberRoles.expiresAt,
        grantedByName: granter.name,
      })
      .from(memberRoles)
      .innerJoin(roleDefinitions, eq(roleDefinitions.key, memberRoles.roleKey))
      .leftJoin(granter, eq(granter.id, memberRoles.grantedBy))
      .where(and(eq(memberRoles.memberId, m.id), isActiveGrant(now)))
      .orderBy(asc(roleDefinitions.label)),
    can(viewer, "audit.view")
      ? db
          .select({
            id: auditLog.id,
            action: auditLog.action,
            actorName: actor.name,
            createdAt: auditLog.createdAt,
          })
          .from(auditLog)
          .leftJoin(actor, eq(actor.id, auditLog.actorMemberId))
          .where(and(eq(auditLog.entityType, "member"), eq(auditLog.entityId, m.id)))
          .orderBy(desc(auditLog.createdAt))
          .limit(10)
      : Promise.resolve([]),
  ]);
  return {
    id: m.id,
    name: m.name,
    avatarUrl: m.avatarUrl,
    gradYear: m.gradYear,
    rollNo: m.rollNo,
    phone: m.phone,
    title: m.title,
    status: m.status,
    isTechAdmin: m.isTechAdmin,
    tier: resolveTier(m, now, rollover),
    derivedTier: deriveTier(m.gradYear, now, rollover),
    yearOfStudy: yearOfStudy(m.gradYear, now, rollover),
    tierOverride: m.tierOverride,
    tierOverrideReason: m.tierOverrideReason,
    tierOverrideUntil: m.tierOverrideUntil,
    overrideActive: Boolean(m.tierOverride && (!m.tierOverrideUntil || m.tierOverrideUntil > now)),
    onboarded: m.onboardedAt !== null,
    lastSeenAt: m.lastSeenAt,
    createdAt: m.createdAt,
    emails,
    logins: logins?.n ?? 0,
    activeSessions: sessions?.n ?? 0,
    roles,
    history,
  };
}

/* ---------------- Access requests ---------------- */

export type AccessRequestRow = {
  id: string;
  name: string;
  email: string;
  gradYear: number | null;
  message: string | null;
  status: "pending" | "approved" | "declined";
  createdAt: Date;
  decidedAt: Date | null;
  decidedByName: string | null;
};

export async function listAccessRequests(
  viewer: Viewer,
): Promise<{ pending: AccessRequestRow[]; decided: AccessRequestRow[] }> {
  assertCan(viewer, "members.manage");
  const decider = alias(members, "decider");
  const base = db
    .select({
      id: accessRequests.id,
      name: accessRequests.name,
      email: accessRequests.email,
      gradYear: accessRequests.gradYear,
      message: accessRequests.message,
      status: accessRequests.status,
      createdAt: accessRequests.createdAt,
      decidedAt: accessRequests.decidedAt,
      decidedByName: decider.name,
    })
    .from(accessRequests)
    .leftJoin(decider, eq(decider.id, accessRequests.decidedBy));
  const [pending, decided] = await Promise.all([
    base.where(eq(accessRequests.status, "pending")).orderBy(asc(accessRequests.createdAt)),
    db
      .select({
        id: accessRequests.id,
        name: accessRequests.name,
        email: accessRequests.email,
        gradYear: accessRequests.gradYear,
        message: accessRequests.message,
        status: accessRequests.status,
        createdAt: accessRequests.createdAt,
        decidedAt: accessRequests.decidedAt,
        decidedByName: decider.name,
      })
      .from(accessRequests)
      .leftJoin(decider, eq(decider.id, accessRequests.decidedBy))
      .where(ne(accessRequests.status, "pending"))
      .orderBy(desc(accessRequests.decidedAt))
      .limit(20),
  ]);
  return { pending, decided };
}

/* ---------------- Roles ---------------- */

export type RoleSummary = {
  key: string;
  label: string;
  description: string;
  permissions: Permission[];
  isSystem: boolean;
  holders: number;
  canEdit: boolean;
  canGrant: boolean;
  hasAdminOnly: boolean;
};

function toPermissions(list: readonly string[]): Permission[] {
  return list.filter(isPermission);
}

export async function listRoleDefinitions(viewer: Viewer): Promise<RoleSummary[]> {
  assertAny(viewer, ["roles.grant", "roles.define"]);
  const now = new Date();
  const [defs, holders] = await Promise.all([
    db.select().from(roleDefinitions).orderBy(asc(roleDefinitions.label)),
    db
      .select({ key: memberRoles.roleKey, n: count() })
      .from(memberRoles)
      .innerJoin(members, eq(members.id, memberRoles.memberId))
      .where(and(isActiveGrant(now), ne(members.status, "inactive")))
      .groupBy(memberRoles.roleKey),
  ]);
  const counts = new Map(holders.map((h) => [h.key, h.n]));
  return defs.map((d) => summarise(viewer, d, counts.get(d.key) ?? 0));
}

function summarise(viewer: Viewer, d: typeof roleDefinitions.$inferSelect, holders: number): RoleSummary {
  return {
    key: d.key,
    label: d.label,
    description: d.description,
    permissions: toPermissions(d.permissions),
    isSystem: d.isSystem,
    holders,
    canEdit: can(viewer, "roles.define") && canDefineRole(viewer, d.permissions),
    canGrant: can(viewer, "roles.grant") && canGrantRole(viewer, d.permissions),
    hasAdminOnly: d.permissions.some((p) => isPermission(p) && ADMIN_ONLY.includes(p)),
  };
}

export type RoleHolder = {
  grantId: string;
  memberId: string;
  name: string;
  avatarUrl: string | null;
  grantedAt: Date;
  expiresAt: Date | null;
  grantedByName: string | null;
};

export type RoleDetail = RoleSummary & {
  holderList: RoleHolder[];
  ended: {
    grantId: string;
    name: string;
    endedAt: Date;
    reason: "revoked" | "expired";
    byName: string | null;
  }[];
  defaultExpiry: Date;
};

export async function getRoleDefinition(viewer: Viewer, key: string): Promise<RoleDetail | null> {
  assertAny(viewer, ["roles.grant", "roles.define"]);
  const [d] = await db.select().from(roleDefinitions).where(eq(roleDefinitions.key, key)).limit(1);
  if (!d) return null;
  const now = new Date();
  const { rollover } = await loadSettings();
  const granter = alias(members, "granter");
  const revoker = alias(members, "revoker");
  const [holderList, endedRows] = await Promise.all([
    db
      .select({
        grantId: memberRoles.id,
        memberId: members.id,
        name: members.name,
        avatarUrl: members.avatarUrl,
        grantedAt: memberRoles.grantedAt,
        expiresAt: memberRoles.expiresAt,
        grantedByName: granter.name,
      })
      .from(memberRoles)
      .innerJoin(members, eq(members.id, memberRoles.memberId))
      .leftJoin(granter, eq(granter.id, memberRoles.grantedBy))
      .where(and(eq(memberRoles.roleKey, key), isActiveGrant(now), ne(members.status, "inactive")))
      .orderBy(asc(members.name)),
    db
      .select({
        grantId: memberRoles.id,
        name: members.name,
        revokedAt: memberRoles.revokedAt,
        expiresAt: memberRoles.expiresAt,
        byName: revoker.name,
      })
      .from(memberRoles)
      .innerJoin(members, eq(members.id, memberRoles.memberId))
      .leftJoin(revoker, eq(revoker.id, memberRoles.revokedBy))
      .where(
        and(
          eq(memberRoles.roleKey, key),
          or(isNotNull(memberRoles.revokedAt), lte(memberRoles.expiresAt, now)),
        ),
      )
      .orderBy(desc(sql`coalesce(${memberRoles.revokedAt}, ${memberRoles.expiresAt})`))
      .limit(20),
  ]);
  return {
    ...summarise(viewer, d, holderList.length),
    holderList,
    ended: endedRows.map((r) => {
      // A grant closed at (or after) its own expiry ran out; one closed earlier was revoked.
      const revoked =
        r.revokedAt !== null && !(r.expiresAt && r.revokedAt.getTime() >= r.expiresAt.getTime());
      return {
        grantId: r.grantId,
        name: r.name,
        endedAt: (revoked ? r.revokedAt : (r.expiresAt ?? r.revokedAt))!,
        reason: revoked ? ("revoked" as const) : ("expired" as const),
        byName: revoked ? r.byName : null,
      };
    }),
    defaultExpiry: nextRolloverDate(now, rollover),
  };
}

/* ---------------- Tier overrides and tech admins ---------------- */

export type TierOverrideRow = {
  id: string;
  name: string;
  avatarUrl: string | null;
  derivedTier: Tier;
  override: Tier;
  reason: string | null;
  until: Date | null;
  expired: boolean;
};

export async function listTierOverrides(viewer: Viewer): Promise<TierOverrideRow[]> {
  assertCan(viewer, "tier.override");
  const { rollover } = await loadSettings();
  const now = new Date();
  const rows = await db
    .select()
    .from(members)
    .where(isNotNull(members.tierOverride))
    .orderBy(asc(members.name));
  return rows.map((m) => ({
    id: m.id,
    name: m.name,
    avatarUrl: m.avatarUrl,
    derivedTier: deriveTier(m.gradYear, now, rollover),
    override: m.tierOverride!,
    reason: m.tierOverrideReason,
    until: m.tierOverrideUntil,
    expired: Boolean(m.tierOverrideUntil && m.tierOverrideUntil <= now),
  }));
}

export async function listTechAdmins(viewer: Viewer): Promise<
  {
    id: string;
    name: string;
    avatarUrl: string | null;
    status: string;
    lastSeenAt: Date | null;
    email: string | null;
  }[]
> {
  assertCan(viewer, "techadmin.manage");
  const rows = await db
    .select({
      id: members.id,
      name: members.name,
      avatarUrl: members.avatarUrl,
      status: members.status,
      lastSeenAt: members.lastSeenAt,
      email: memberEmails.email,
    })
    .from(members)
    .leftJoin(memberEmails, and(eq(memberEmails.memberId, members.id), eq(memberEmails.isPrimary, true)))
    .where(eq(members.isTechAdmin, true))
    .orderBy(asc(members.name));
  return rows;
}

/* ---------------- Audit log ---------------- */

export const AUDIT_PAGE_SIZE = 30;

export type AuditFilters = {
  actor?: string;
  action?: string;
  entity?: string;
  /** An entity id, e.g. one member's history. */
  target?: string;
  from?: string;
  to?: string;
  page?: number;
};
export type AuditRow = {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actorId: string | null;
  actorName: string | null;
  /** The member's name when the entity is a member. */
  targetName: string | null;
  before: unknown;
  after: unknown;
  createdAt: Date;
};

function istDay(value: string | undefined, endOfDay: boolean): Date | null {
  const m = value?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const start = istMidnight(y, mo, d);
  return endOfDay ? new Date(start.getTime() + DAY) : start;
}

export async function listAuditLog(
  viewer: Viewer,
  filters: AuditFilters = {},
): Promise<{
  rows: AuditRow[];
  page: number;
  hasMore: boolean;
  actions: string[];
  entityTypes: string[];
  actors: { id: string; name: string }[];
}> {
  assertCan(viewer, "audit.view");
  const page = Math.max(1, Math.floor(filters.page ?? 1));
  const where: SQL[] = [];
  if (filters.actor === "system") where.push(isNull(auditLog.actorMemberId));
  else if (filters.actor) where.push(eq(auditLog.actorMemberId, filters.actor));
  if (filters.action) where.push(eq(auditLog.action, filters.action));
  if (filters.entity) where.push(eq(auditLog.entityType, filters.entity));
  if (filters.target) where.push(eq(auditLog.entityId, filters.target));
  const from = istDay(filters.from, false);
  const to = istDay(filters.to, true);
  if (from) where.push(gte(auditLog.createdAt, from));
  if (to) where.push(lt(auditLog.createdAt, to));

  const actor = alias(members, "actor");
  const target = alias(members, "target");
  const [rows, actions, entityTypes, actors] = await Promise.all([
    db
      .select({
        id: auditLog.id,
        action: auditLog.action,
        entityType: auditLog.entityType,
        entityId: auditLog.entityId,
        actorId: auditLog.actorMemberId,
        actorName: actor.name,
        targetName: target.name,
        before: auditLog.before,
        after: auditLog.after,
        createdAt: auditLog.createdAt,
      })
      .from(auditLog)
      .leftJoin(actor, eq(actor.id, auditLog.actorMemberId))
      .leftJoin(
        target,
        and(eq(auditLog.entityType, "member"), sql`${target.id}::text = ${auditLog.entityId}`),
      )
      .where(where.length ? and(...where) : undefined)
      .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
      .limit(AUDIT_PAGE_SIZE + 1)
      .offset((page - 1) * AUDIT_PAGE_SIZE),
    db.selectDistinct({ action: auditLog.action }).from(auditLog).orderBy(asc(auditLog.action)),
    db.selectDistinct({ entityType: auditLog.entityType }).from(auditLog).orderBy(asc(auditLog.entityType)),
    db
      .selectDistinct({ id: members.id, name: members.name })
      .from(auditLog)
      .innerJoin(members, eq(members.id, auditLog.actorMemberId))
      .orderBy(asc(members.name)),
  ]);
  return {
    rows: rows.slice(0, AUDIT_PAGE_SIZE),
    page,
    hasMore: rows.length > AUDIT_PAGE_SIZE,
    actions: actions.map((a) => a.action),
    entityTypes: entityTypes.map((e) => e.entityType),
    actors,
  };
}

/* ---------------- Settings ---------------- */

export async function getAdminSettings(
  viewer: Viewer,
): Promise<{ values: Settings; updated: Partial<Record<string, { at: Date; byName: string | null }>> }> {
  assertCan(viewer, "settings.manage");
  const by = alias(members, "by");
  const [values, rows] = await Promise.all([
    loadSettings(),
    db
      .select({ key: settings.key, at: settings.updatedAt, byName: by.name })
      .from(settings)
      .leftJoin(by, eq(by.id, settings.updatedBy)),
  ]);
  return { values, updated: Object.fromEntries(rows.map((r) => [r.key, { at: r.at, byName: r.byName }])) };
}

/* ---------------- Society health ---------------- */

export type SocietyHealth = {
  weeklyActive: number;
  currentMembers: number;
  byYear: { year: number; active: number; total: number }[];
  alumniActive: number;
  meetsThisMonth: number;
  attendance: { average: number | null; meets: number };
  projects: { proposed: number; active: number; completed: number };
  opportunitiesThisMonth: number;
  applications: { applied: number; shortlisted: number; selected: number; rejected: number; since: Date };
};

/**
 * Adoption is the success metric, so the council sees it (docs/modules/11). Aggregates only: no
 * names, no individual attendance or application outcomes.
 */
export async function getSocietyHealth(viewer: Viewer, now: Date = new Date()): Promise<SocietyHealth> {
  assertCan(viewer, "audit.view");
  const { rollover } = await loadSettings();
  const weekAgo = new Date(now.getTime() - 7 * DAY);
  const { year, month } = istParts(now);
  const monthStart = istMidnight(year, month, 1);
  const monthEnd = month === 12 ? istMidnight(year + 1, 1, 1) : istMidnight(year, month + 1, 1);
  const E = academicYearEnd(now, rollover);
  const yearStart = istMidnight(E - 1, rollover.month, rollover.day);

  const [roster, activeRows, [meetCount], perMeet, projectRows, [oppCount], appRows] = await Promise.all([
    db
      .select({ id: members.id, gradYear: members.gradYear, status: members.status })
      .from(members)
      .where(ne(members.status, "inactive")),
    db
      .selectDistinct({ id: members.id })
      .from(members)
      .leftJoin(user, eq(user.memberId, members.id))
      .leftJoin(session, eq(session.userId, user.id))
      .where(
        and(
          ne(members.status, "inactive"),
          or(gte(members.lastSeenAt, weekAgo), gte(session.updatedAt, weekAgo)),
        ),
      ),
    db
      .select({ n: count() })
      .from(meets)
      .where(
        and(gte(meets.startsAt, monthStart), lt(meets.startsAt, monthEnd), ne(meets.status, "cancelled")),
      ),
    db
      .select({
        meetId: attendanceRecords.meetId,
        present: sql<number>`count(*) filter (where ${attendanceRecords.status} = 'present')`.mapWith(Number),
        total: count(),
      })
      .from(attendanceRecords)
      .innerJoin(meets, eq(meets.id, attendanceRecords.meetId))
      .where(
        and(
          eq(meets.countsTowardStats, true),
          ne(meets.status, "cancelled"),
          gte(meets.startsAt, new Date(now.getTime() - 90 * DAY)),
          lte(meets.startsAt, now),
        ),
      )
      .groupBy(attendanceRecords.meetId),
    db.select({ status: projects.status, n: count() }).from(projects).groupBy(projects.status),
    db
      .select({ n: count() })
      .from(opportunities)
      .where(
        and(
          gte(opportunities.createdAt, monthStart),
          lt(opportunities.createdAt, monthEnd),
          isNull(opportunities.hiddenAt),
        ),
      ),
    db
      .select({ status: opportunityApplications.status, n: count() })
      .from(opportunityApplications)
      .where(gte(opportunityApplications.createdAt, yearStart))
      .groupBy(opportunityApplications.status),
  ]);

  const active = new Set(activeRows.map((r) => r.id));
  const byYear = new Map<number, { active: number; total: number }>(
    [1, 2, 3, 4].map((y) => [y, { active: 0, total: 0 }]),
  );
  let alumniActive = 0;
  for (const m of roster) {
    const y = m.status === "alumni" ? null : yearOfStudy(m.gradYear, now, rollover);
    if (y === null) {
      if (active.has(m.id)) alumniActive++;
      continue;
    }
    const bucket = byYear.get(Math.min(4, y))!;
    bucket.total++;
    if (active.has(m.id)) bucket.active++;
  }
  const yearRows = [...byYear.entries()].map(([year, v]) => ({ year, ...v }));
  const rates = perMeet.filter((m) => m.total > 0).map((m) => m.present / m.total);
  const projectCount = (s: string) => projectRows.find((r) => r.status === s)?.n ?? 0;
  const appCount = (s: string) => appRows.find((r) => r.status === s)?.n ?? 0;

  return {
    weeklyActive: yearRows.reduce((a, r) => a + r.active, 0),
    currentMembers: yearRows.reduce((a, r) => a + r.total, 0),
    byYear: yearRows,
    alumniActive,
    meetsThisMonth: meetCount?.n ?? 0,
    attendance: {
      average: rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : null,
      meets: rates.length,
    },
    projects: {
      proposed: projectCount("proposed"),
      active: projectCount("active"),
      completed: projectCount("completed"),
    },
    opportunitiesThisMonth: oppCount?.n ?? 0,
    applications: {
      applied: appCount("applied"),
      shortlisted: appCount("shortlisted"),
      selected: appCount("selected"),
      rejected: appCount("rejected"),
      since: yearStart,
    },
  };
}

/* ---------------- Handover ---------------- */

export async function getHandoverState(viewer: Viewer): Promise<{
  items: Partial<Record<HandoverItemId, { done: boolean; note: string }>>;
  lastRecorded: { at: Date; byName: string | null } | null;
  techAdmins: { id: string; name: string }[];
}> {
  assertCan(viewer, "techadmin.manage");
  const actor = alias(members, "actor");
  const [s, [last], techAdmins] = await Promise.all([
    loadSettings(),
    db
      .select({ at: auditLog.createdAt, byName: actor.name })
      .from(auditLog)
      .leftJoin(actor, eq(actor.id, auditLog.actorMemberId))
      .where(eq(auditLog.action, "handover.record"))
      .orderBy(desc(auditLog.createdAt))
      .limit(1),
    db
      .select({ id: members.id, name: members.name })
      .from(members)
      .where(and(eq(members.isTechAdmin, true), ne(members.status, "inactive")))
      .orderBy(asc(members.name)),
  ]);
  return {
    items: s.handover.items as Partial<Record<HandoverItemId, { done: boolean; note: string }>>,
    lastRecorded: last ?? null,
    techAdmins,
  };
}

/* ---------------- Badges ---------------- */

export async function listBadgesForAdmin(viewer: Viewer): Promise<{
  catalog: {
    key: string;
    name: string;
    description: string;
    category: string;
    kind: "auto" | "manual";
    isActive: boolean;
    holders: number;
  }[];
  recent: {
    id: string;
    memberId: string;
    memberName: string;
    badgeName: string;
    category: string;
    message: string | null;
    awardedAt: Date;
    awardedByName: string | null;
  }[];
}> {
  assertAny(viewer, ["badge.award", "badge.manage_catalog"]);
  const awardee = alias(members, "awardee");
  const awarder = alias(members, "awarder");
  const [catalog, holders, recent] = await Promise.all([
    db.select().from(badges).orderBy(asc(badges.category), asc(badges.name)),
    db.select({ key: memberBadges.badgeKey, n: count() }).from(memberBadges).groupBy(memberBadges.badgeKey),
    db
      .select({
        id: memberBadges.id,
        memberId: awardee.id,
        memberName: awardee.name,
        badgeName: badges.name,
        category: badges.category,
        message: memberBadges.message,
        awardedAt: memberBadges.awardedAt,
        awardedByName: awarder.name,
      })
      .from(memberBadges)
      .innerJoin(badges, eq(badges.key, memberBadges.badgeKey))
      .innerJoin(awardee, eq(awardee.id, memberBadges.memberId))
      .innerJoin(awarder, eq(awarder.id, memberBadges.awardedBy))
      .where(eq(badges.kind, "manual"))
      .orderBy(desc(memberBadges.awardedAt))
      .limit(15),
  ]);
  const counts = new Map(holders.map((h) => [h.key, h.n]));
  return {
    catalog: catalog.map((b) => ({
      key: b.key,
      name: b.name,
      description: b.description,
      category: b.category,
      kind: b.kind,
      isActive: b.isActive,
      holders: counts.get(b.key) ?? 0,
    })),
    recent,
  };
}

/* ---------------- Imports ---------------- */

export type MemberImportRun = {
  id: string;
  fileName: string | null;
  summary: { create: number; update: number; unchanged: number; error: number; rows: number };
  validOnly: boolean;
  byName: string | null;
  createdAt: Date;
};

/** Recent roster imports for the imports index. The raw text stays in the DB; only counts are listed. */
export async function listMemberImports(viewer: Viewer, limit = 10): Promise<MemberImportRun[]> {
  assertAny(viewer, ["data.import", "members.manage"]);
  const by = alias(members, "by");
  return db
    .select({
      id: memberImports.id,
      fileName: memberImports.fileName,
      summary: memberImports.summary,
      validOnly: memberImports.validOnly,
      byName: by.name,
      createdAt: memberImports.createdAt,
    })
    .from(memberImports)
    .leftJoin(by, eq(by.id, memberImports.createdBy))
    .orderBy(desc(memberImports.createdAt))
    .limit(limit);
}
