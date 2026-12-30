import { randomUUID } from "node:crypto";
import type { Tier } from "@/lib/tiers";
import type { Viewer } from "@/server/authz/access";
import { loadViewerForMember } from "@/server/authz/load-viewer";
import { STARTER_ROLES } from "@/server/authz/permissions";
import { db } from "@/server/db";
import { memberEmails, memberRoles, members, roleDefinitions } from "@/server/db/schema";
import { seedBadges } from "./factories-badges";

/** Tests run "today" = 30 Dec 2026, so the academic year ends in E = 2027. */
export const NOW = new Date("2026-12-30T06:30:00Z");

/** Grad years that give each tier on NOW. */
export const GRAD_YEAR: Record<Tier | "alumni", number> = {
  alumni: 2026,
  honorable: 2027,
  council: 2028,
  core: 2029,
  member: 2030,
};

export async function seedStarterRoles() {
  await db
    .insert(roleDefinitions)
    .values(STARTER_ROLES.map((r) => ({ ...r, isSystem: true })))
    .onConflictDoNothing();
}

type MemberOpts = {
  name?: string;
  tier?: Tier | "alumni";
  gradYear?: number;
  email?: string;
  isTechAdmin?: boolean;
  status?: "active" | "alumni" | "inactive";
  onboarded?: boolean;
  openToCollab?: boolean;
  rollNo?: string;
  phone?: string;
  phoneVisible?: boolean;
};

export async function createMember(opts: MemberOpts = {}) {
  const name = opts.name ?? `Person ${randomUUID().slice(0, 6)}`;
  const tier = opts.tier ?? "member";
  const [m] = await db
    .insert(members)
    .values({
      name,
      gradYear: opts.gradYear ?? GRAD_YEAR[tier],
      isTechAdmin: opts.isTechAdmin ?? false,
      status: opts.status ?? (tier === "alumni" ? "alumni" : "active"),
      onboardedAt: opts.onboarded === false ? null : NOW,
      openToCollab: opts.openToCollab ?? false,
      rollNo: opts.rollNo ?? null,
      phone: opts.phone ?? null,
      phoneVisible: opts.phoneVisible ?? false,
    })
    .returning();
  if (!m) throw new Error("insert failed");
  const email = (
    opts.email ?? `${name.toLowerCase().replace(/[^a-z0-9]+/g, ".")}.${m.id.slice(0, 4)}@example.com`
  ).toLowerCase();
  await db.insert(memberEmails).values({ memberId: m.id, email, isPrimary: true });
  return { ...m, email };
}

export async function grantRole(memberId: string, roleKey: string, expiresAt: Date | null = null) {
  await db.insert(memberRoles).values({ memberId, roleKey, expiresAt });
}

export async function viewerFor(memberId: string, now: Date = NOW): Promise<Viewer> {
  const v = await loadViewerForMember(`user-${memberId}`, memberId, now);
  if (!v) throw new Error("no viewer (inactive?)");
  return v;
}

/** One member per tier plus a tech admin and an attendance manager (a 1st year with the role). */
export async function createCast() {
  await seedStarterRoles();
  await seedBadges();
  const firstYear = await createMember({ name: "Arjun Nair", tier: "member" });
  const firstYear2 = await createMember({ name: "Sara Khan", tier: "member" });
  const core = await createMember({ name: "Dev Khanna", tier: "core" });
  const council = await createMember({ name: "Ananya Iyer", tier: "council" });
  const honorable = await createMember({ name: "Riya Malhotra", tier: "honorable" });
  const alumni = await createMember({ name: "Kabir Sethi", tier: "alumni" });
  const techAdmin = await createMember({ name: "Arnav Admin", tier: "core", isTechAdmin: true });
  const attendanceManager = await createMember({ name: "Meher Gill", tier: "member" });
  await grantRole(attendanceManager.id, "attendance_manager");
  return { firstYear, firstYear2, core, council, honorable, alumni, techAdmin, attendanceManager };
}

export type Cast = Awaited<ReturnType<typeof createCast>>;
