import "server-only";
import { and, asc, desc, eq, ilike, inArray, isNull, ne, or, sql } from "drizzle-orm";
import type { Tier } from "@/lib/tiers";
import { assertCan, can, type Viewer } from "@/server/authz/access";
import { resolveTier, yearOfStudy } from "@/server/authz/tier";
import { db } from "@/server/db";
import {
  badges,
  memberBadges,
  memberEmails,
  memberInterests,
  memberLinks,
  memberRoles,
  memberSkills,
  members,
  projectMembers,
  projects,
  roleDefinitions,
} from "@/server/db/schema";
import { getSettings } from "./settings";

/**
 * People DAL (docs/modules/01, privacy docs/03 §5.1). Every signed-in member sees name, photo,
 * pronouns, tier/title, bio, skills, interests, handles, email, roll number, and phone only if the
 * person opted in. Never attendance, learning progress, excuse reasons or votes.
 */

export type PersonCard = {
  id: string;
  name: string;
  avatarUrl: string | null;
  title: string | null;
  tier: Tier;
  yearOfStudy: number | null;
  skills: string[];
  openToCollab: boolean;
};

export type DirectoryFilters = { q?: string; tier?: Tier; skills?: string[]; collab?: boolean };

export async function listPeople(viewer: Viewer, filters: DirectoryFilters = {}): Promise<PersonCard[]> {
  assertCan(viewer, "people.view");
  const { rollover } = await getSettings();
  const now = new Date();
  const conds = [ne(members.status, "inactive")];
  const q = filters.q?.trim();
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    conds.push(
      or(
        ilike(members.name, like),
        ilike(members.bio, like),
        sql`exists (select 1 from ${memberSkills} where ${memberSkills.memberId} = ${members.id} and ${memberSkills.label} ilike ${like})`,
        sql`exists (select 1 from ${memberInterests} where ${memberInterests.memberId} = ${members.id} and ${memberInterests.label} ilike ${like})`,
      )!,
    );
  }
  for (const skill of filters.skills ?? []) {
    conds.push(
      sql`exists (select 1 from ${memberSkills} where ${memberSkills.memberId} = ${members.id} and lower(${memberSkills.label}) = ${skill.toLowerCase()})`,
    );
  }
  if (filters.collab) conds.push(eq(members.openToCollab, true));

  const rows = await db
    .select({
      id: members.id,
      name: members.name,
      avatarUrl: members.avatarUrl,
      title: members.title,
      gradYear: members.gradYear,
      tierOverride: members.tierOverride,
      tierOverrideUntil: members.tierOverrideUntil,
      openToCollab: members.openToCollab,
    })
    .from(members)
    .where(and(...conds))
    .orderBy(asc(members.name));

  const skillRows = rows.length
    ? await db
        .select({ memberId: memberSkills.memberId, label: memberSkills.label })
        .from(memberSkills)
        .where(
          inArray(
            memberSkills.memberId,
            rows.map((r) => r.id),
          ),
        )
    : [];
  const skillsBy = new Map<string, string[]>();
  for (const s of skillRows) skillsBy.set(s.memberId, [...(skillsBy.get(s.memberId) ?? []), s.label]);

  return rows
    .map((r) => ({
      id: r.id,
      name: r.name,
      avatarUrl: r.avatarUrl,
      title: r.title,
      tier: resolveTier(r, now, rollover),
      yearOfStudy: yearOfStudy(r.gradYear, now, rollover),
      skills: skillsBy.get(r.id) ?? [],
      openToCollab: r.openToCollab,
    }))
    .filter((p) => !filters.tier || p.tier === filters.tier);
}

export type ProfileLink = { id: string; platform: string; url: string };

export type Profile = PersonCard & {
  pronouns: string | null;
  bio: string | null;
  interests: string[];
  links: ProfileLink[];
  email: string | null;
  rollNo: string | null;
  phone: string | null;
  isAlumni: boolean;
  roles: { key: string; label: string }[];
  badges: {
    key: string;
    name: string;
    description: string;
    level: number;
    category: string;
    message: string | null;
    awardedAt: Date;
  }[];
  projects: {
    id: string;
    slug: string;
    title: string;
    tagline: string;
    status: string;
    role: string;
    roleTitle: string | null;
  }[];
  isSelf: boolean;
  canEdit: boolean;
};

export async function getProfile(viewer: Viewer, memberId: string): Promise<Profile | null> {
  assertCan(viewer, "people.view");
  const [m] = await db.select().from(members).where(eq(members.id, memberId)).limit(1);
  if (!m || m.status === "inactive") return null;
  const { rollover } = await getSettings();
  const now = new Date();
  const isSelf = viewer.memberId === m.id;

  const [skills, interests, links, emails, roles, badgeRows, projectRows] = await Promise.all([
    db.select({ label: memberSkills.label }).from(memberSkills).where(eq(memberSkills.memberId, m.id)),
    db
      .select({ label: memberInterests.label })
      .from(memberInterests)
      .where(eq(memberInterests.memberId, m.id)),
    db
      .select({ id: memberLinks.id, platform: memberLinks.platform, url: memberLinks.url })
      .from(memberLinks)
      .where(eq(memberLinks.memberId, m.id))
      .orderBy(asc(memberLinks.createdAt)),
    db
      .select({ email: memberEmails.email, isPrimary: memberEmails.isPrimary })
      .from(memberEmails)
      .where(eq(memberEmails.memberId, m.id))
      .orderBy(desc(memberEmails.isPrimary)),
    db
      .select({ key: roleDefinitions.key, label: roleDefinitions.label, expiresAt: memberRoles.expiresAt })
      .from(memberRoles)
      .innerJoin(roleDefinitions, eq(roleDefinitions.key, memberRoles.roleKey))
      .where(and(eq(memberRoles.memberId, m.id), isNull(memberRoles.revokedAt))),
    db
      .select({
        key: badges.key,
        name: badges.name,
        description: badges.description,
        category: badges.category,
        level: memberBadges.level,
        message: memberBadges.message,
        awardedAt: memberBadges.awardedAt,
      })
      .from(memberBadges)
      .innerJoin(badges, eq(badges.key, memberBadges.badgeKey))
      .where(eq(memberBadges.memberId, m.id))
      .orderBy(desc(memberBadges.awardedAt)),
    db
      .select({
        id: projects.id,
        slug: projects.slug,
        title: projects.title,
        tagline: projects.tagline,
        status: projects.status,
        role: projectMembers.role,
        roleTitle: projectMembers.roleTitle,
      })
      .from(projectMembers)
      .innerJoin(projects, eq(projects.id, projectMembers.projectId))
      .where(
        and(
          eq(projectMembers.memberId, m.id),
          isNull(projectMembers.leftAt),
          inArray(projects.status, ["active", "paused", "completed"]),
        ),
      )
      .orderBy(desc(projects.updatedAt)),
  ]);

  const yos = yearOfStudy(m.gradYear, now, rollover);
  return {
    id: m.id,
    name: m.name,
    avatarUrl: m.avatarUrl,
    title: m.title,
    tier: resolveTier(m, now, rollover),
    yearOfStudy: yos,
    skills: skills.map((s) => s.label),
    openToCollab: m.openToCollab,
    pronouns: m.pronouns,
    bio: m.bio,
    interests: interests.map((i) => i.label),
    links,
    email: emails[0]?.email ?? null,
    rollNo: m.rollNo,
    // D-030: phone only if the person opted in (or it's your own profile).
    phone: m.phoneVisible || isSelf ? m.phone : null,
    isAlumni: yos === null,
    roles: roles.filter((r) => !r.expiresAt || r.expiresAt > now).map(({ key, label }) => ({ key, label })),
    badges: badgeRows,
    projects: projectRows,
    isSelf,
    canEdit: isSelf || viewer.isTechAdmin,
  };
}

export type EditableProfile = {
  id: string;
  name: string;
  pronouns: string | null;
  bio: string | null;
  avatarUrl: string | null;
  phone: string | null;
  phoneVisible: boolean;
  openToCollab: boolean;
  rollNo: string | null;
  skills: string[];
  interests: string[];
  links: { platform: string; url: string }[];
};

export async function getEditableProfile(
  viewer: Viewer,
  memberId = viewer.memberId,
): Promise<EditableProfile | null> {
  if (memberId !== viewer.memberId && !viewer.isTechAdmin) return null;
  const [m] = await db.select().from(members).where(eq(members.id, memberId)).limit(1);
  if (!m) return null;
  const [skills, interests, links] = await Promise.all([
    db.select({ label: memberSkills.label }).from(memberSkills).where(eq(memberSkills.memberId, m.id)),
    db
      .select({ label: memberInterests.label })
      .from(memberInterests)
      .where(eq(memberInterests.memberId, m.id)),
    db
      .select({ platform: memberLinks.platform, url: memberLinks.url })
      .from(memberLinks)
      .where(eq(memberLinks.memberId, m.id))
      .orderBy(asc(memberLinks.createdAt)),
  ]);
  return {
    id: m.id,
    name: m.name,
    pronouns: m.pronouns,
    bio: m.bio,
    avatarUrl: m.avatarUrl,
    phone: m.phone,
    phoneVisible: m.phoneVisible,
    openToCollab: m.openToCollab,
    rollNo: m.rollNo,
    skills: skills.map((s) => s.label),
    interests: interests.map((i) => i.label),
    links,
  };
}

/** Most common skills/interests across the roster, for chip suggestions. */
export async function listPopularLabels(
  viewer: Viewer,
  kind: "skills" | "interests",
  limit = 30,
): Promise<string[]> {
  if (!can(viewer, "people.view")) return [];
  const table = kind === "skills" ? memberSkills : memberInterests;
  const rows = await db
    .select({ label: table.label, n: sql<number>`count(*)::int` })
    .from(table)
    .groupBy(table.label)
    .orderBy(desc(sql`count(*)`), asc(table.label))
    .limit(limit);
  return rows.map((r) => r.label);
}

/** Lightweight member list for pickers (tasks, roles, attendance). Active members only. */
export async function listMemberOptions(
  viewer: Viewer,
): Promise<{ id: string; name: string; avatarUrl: string | null; tier: Tier; yearOfStudy: number | null }[]> {
  assertCan(viewer, "people.view");
  const { rollover } = await getSettings();
  const now = new Date();
  const rows = await db
    .select({
      id: members.id,
      name: members.name,
      avatarUrl: members.avatarUrl,
      gradYear: members.gradYear,
      tierOverride: members.tierOverride,
      tierOverrideUntil: members.tierOverrideUntil,
    })
    .from(members)
    .where(ne(members.status, "inactive"))
    .orderBy(asc(members.name));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    avatarUrl: r.avatarUrl,
    tier: resolveTier(r, now, rollover),
    yearOfStudy: yearOfStudy(r.gradYear, now, rollover),
  }));
}
