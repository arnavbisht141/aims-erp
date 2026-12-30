import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  grantRole,
  revokeRole,
  saveRoleDefinition,
  setTechAdmin,
  setTierOverride,
} from "@/server/actions/admin";
import { can } from "@/server/authz/access";
import { getRoleDefinition, listRoleDefinitions } from "@/server/data/admin";
import { db } from "@/server/db";
import { auditLog, memberRoles, members, notifications, roleDefinitions } from "@/server/db/schema";
import { createTestDb } from "../helpers/db";
import { NOW, createCast, createMember, viewerFor, type Cast } from "../helpers/factories";
import { actAs } from "../helpers/state";

/**
 * docs/03 §7 escalation and safety invariants, exercised through the real server actions with the
 * session viewer swapped per test. Acceptance criteria from docs/modules/11 are called out by name.
 */
let t: Awaited<ReturnType<typeof createTestDb>>;
let cast: Cast;

const audits = (action: string, entityId?: string) =>
  db
    .select()
    .from(auditLog)
    .where(
      entityId
        ? and(eq(auditLog.action, action), eq(auditLog.entityId, entityId))
        : eq(auditLog.action, action),
    );

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  t = await createTestDb();
  cast = await createCast();
});
afterEach(() => vi.setSystemTime(NOW));
afterAll(async () => {
  vi.useRealTimers();
  await t.close();
});

describe("role definitions (03 §7.1–7.2)", () => {
  it("council cannot create a role containing members.manage (module 11 acceptance)", async () => {
    actAs(await viewerFor(cast.council.id));
    const res = await saveRoleDefinition({
      mode: "create",
      key: "allowlist_helper",
      label: "Allowlist helper",
      permissions: ["members.manage", "meet.create"],
    });
    expect(res).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(
      await db.select().from(roleDefinitions).where(eq(roleDefinitions.key, "allowlist_helper")),
    ).toHaveLength(0);
  });

  it("council can build a role from permissions they hold, and it's audited", async () => {
    actAs(await viewerFor(cast.council.id));
    const res = await saveRoleDefinition({
      mode: "create",
      key: "workshop_lead",
      label: "Workshop lead",
      description: "Runs workshops",
      permissions: ["meet.create", "minutes.write", "meet.create"],
    });
    expect(res.ok).toBe(true);
    const [row] = await db.select().from(roleDefinitions).where(eq(roleDefinitions.key, "workshop_lead"));
    expect(row?.permissions).toEqual(["meet.create", "minutes.write"]);
    expect(await audits("role.create", "workshop_lead")).toHaveLength(1);
  });

  it("a 2nd year without roles.define can't create roles at all", async () => {
    actAs(await viewerFor(cast.core.id));
    const res = await saveRoleDefinition({
      mode: "create",
      key: "core_helper",
      label: "Core helper",
      permissions: ["task.create"],
    });
    expect(res).toMatchObject({ ok: false, error: { code: "forbidden" } });
  });

  it("council can't add an admin-only permission to an existing role", async () => {
    actAs(await viewerFor(cast.council.id));
    const res = await saveRoleDefinition({
      mode: "update",
      key: "attendance_manager",
      label: "Attendance manager",
      permissions: ["attendance.record", "settings.manage"],
    });
    expect(res).toMatchObject({ ok: false, error: { code: "forbidden" } });
    const [row] = await db
      .select()
      .from(roleDefinitions)
      .where(eq(roleDefinitions.key, "attendance_manager"));
    expect(row?.permissions).not.toContain("settings.manage");
  });

  it("only a tech admin can put admin-only permissions in a role, and council then can't edit it", async () => {
    actAs(await viewerFor(cast.techAdmin.id));
    expect(
      (
        await saveRoleDefinition({
          mode: "create",
          key: "data_steward",
          label: "Data steward",
          permissions: ["data.import", "meet.create"],
        })
      ).ok,
    ).toBe(true);
    actAs(await viewerFor(cast.council.id));
    const res = await saveRoleDefinition({
      mode: "update",
      key: "data_steward",
      label: "Renamed",
      permissions: ["meet.create"],
    });
    expect(res).toMatchObject({ ok: false, error: { code: "forbidden" } });
    const list = await listRoleDefinitions(await viewerFor(cast.council.id));
    expect(list.find((r) => r.key === "data_steward")).toMatchObject({
      canEdit: false,
      canGrant: false,
      hasAdminOnly: true,
    });
  });

  it("rejects unknown permissions and bad keys with field errors", async () => {
    actAs(await viewerFor(cast.techAdmin.id));
    const res = await saveRoleDefinition({
      mode: "create",
      key: "Bad Key",
      label: "x",
      permissions: ["everything" as never],
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.fieldErrors?.key?.[0]).toMatch(/lowercase/);
      expect(res.error.fieldErrors?.permissions).toBeDefined();
    }
  });
});

describe("granting and revoking roles", () => {
  it("council grants Attendance manager to a 2nd year until 31 July: works at once, ends after (module 11 acceptance)", async () => {
    actAs(await viewerFor(cast.council.id));
    const res = await grantRole({
      memberId: cast.core.id,
      roleKey: "attendance_manager",
      expiry: "date",
      until: "2027-07-31",
    });
    expect(res.ok).toBe(true);

    const today = await viewerFor(cast.core.id, NOW);
    expect(today.tier).toBe("core");
    expect(can(today, "attendance.record")).toBe(true);
    // 23:30 IST on 31 July: still theirs.
    expect((await viewerFor(cast.core.id, new Date("2027-07-31T18:00:00Z"))).roleKeys).toContain(
      "attendance_manager",
    );
    // 00:01 IST on 1 August: the grant is over (they're council by year now, but the role itself has ended).
    expect((await viewerFor(cast.core.id, new Date("2027-07-31T18:31:00Z"))).roleKeys).not.toContain(
      "attendance_manager",
    );

    expect(await audits("role.grant", cast.core.id)).toHaveLength(1);
    const notes = await db.select().from(notifications).where(eq(notifications.recipientId, cast.core.id));
    expect(notes.some((n) => n.type === "role.changed" && n.title === "You're now Attendance manager")).toBe(
      true,
    );
  });

  it("an expired grant takes the permissions away mid-year", async () => {
    actAs(await viewerFor(cast.council.id));
    expect(
      (
        await grantRole({
          memberId: cast.firstYear.id,
          roleKey: "poll_manager",
          expiry: "date",
          until: "2027-03-31",
        })
      ).ok,
    ).toBe(true);
    expect(can(await viewerFor(cast.firstYear.id, NOW), "poll.create")).toBe(true);
    expect(can(await viewerFor(cast.firstYear.id, new Date("2027-04-01T00:00:00Z")), "poll.create")).toBe(
      false,
    );
  });

  it("defaults the expiry to the next rollover (Open B4)", async () => {
    actAs(await viewerFor(cast.council.id));
    const res = await grantRole({
      memberId: cast.firstYear2.id,
      roleKey: "minutes_keeper",
      expiry: "rollover",
    });
    expect(res.ok && res.data.expiresAt?.toISOString()).toBe("2027-07-31T18:30:00.000Z");
  });

  it("council can't grant a role that contains admin-only permissions", async () => {
    actAs(await viewerFor(cast.council.id));
    const res = await grantRole({
      memberId: cast.firstYear.id,
      roleKey: "data_steward",
      expiry: "permanent",
    });
    expect(res).toMatchObject({ ok: false, error: { code: "forbidden" } });
  });

  it("a 2nd year can't grant roles, even ones whose permissions they hold", async () => {
    actAs(await viewerFor(cast.core.id));
    const res = await grantRole({
      memberId: cast.firstYear.id,
      roleKey: "resource_curator",
      expiry: "rollover",
    });
    expect(res).toMatchObject({ ok: false, error: { code: "forbidden" } });
  });

  it("refuses a duplicate grant, but renews one that has expired", async () => {
    const member = await createMember({ name: "Renew Me", tier: "member" });
    actAs(await viewerFor(cast.council.id));
    expect(
      (await grantRole({ memberId: member.id, roleKey: "announcer", expiry: "date", until: "2027-01-15" }))
        .ok,
    ).toBe(true);
    expect(await grantRole({ memberId: member.id, roleKey: "announcer", expiry: "permanent" })).toMatchObject(
      { ok: false, error: { code: "conflict" } },
    );

    vi.setSystemTime(new Date("2027-01-20T06:00:00Z"));
    actAs(await viewerFor(cast.council.id, new Date("2027-01-20T06:00:00Z")));
    expect((await grantRole({ memberId: member.id, roleKey: "announcer", expiry: "permanent" })).ok).toBe(
      true,
    );
    const rows = await db
      .select()
      .from(memberRoles)
      .where(and(eq(memberRoles.memberId, member.id), eq(memberRoles.roleKey, "announcer")));
    expect(rows).toHaveLength(2);
    const old = rows.find((r) => r.expiresAt !== null)!;
    expect(old.revokedAt?.toISOString()).toBe(old.expiresAt?.toISOString());
    const detail = await getRoleDefinition(await viewerFor(cast.council.id), "announcer");
    expect(detail?.ended.find((e) => e.grantId === old.id)?.reason).toBe("expired");
  });

  it("rejects a custom end date in the past", async () => {
    actAs(await viewerFor(cast.council.id));
    const res = await grantRole({
      memberId: cast.firstYear.id,
      roleKey: "reel_manager",
      expiry: "date",
      until: "2026-12-01",
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.fieldErrors?.until?.[0]).toMatch(/future/);
  });

  it("revoking ends the role now, is audited, and needs the role's permissions", async () => {
    actAs(await viewerFor(cast.techAdmin.id));
    const steward = await grantRole({
      memberId: cast.firstYear2.id,
      roleKey: "data_steward",
      expiry: "permanent",
    });
    expect(steward.ok).toBe(true);

    actAs(await viewerFor(cast.council.id));
    if (steward.ok)
      expect(await revokeRole({ grantId: steward.data.grantId })).toMatchObject({
        ok: false,
        error: { code: "forbidden" },
      });

    const [grant] = await db
      .select()
      .from(memberRoles)
      .where(and(eq(memberRoles.memberId, cast.core.id), eq(memberRoles.roleKey, "attendance_manager")));
    expect((await revokeRole({ grantId: grant!.id })).ok).toBe(true);
    expect(can(await viewerFor(cast.core.id), "attendance.record")).toBe(false);
    expect(await audits("role.revoke", cast.core.id)).toHaveLength(1);
    expect(await revokeRole({ grantId: grant!.id })).toMatchObject({
      ok: false,
      error: { code: "conflict" },
    });
  });
});

describe("tech admins and tier overrides (03 §7.3–7.4)", () => {
  it("council can't grant or revoke tech admin", async () => {
    actAs(await viewerFor(cast.council.id));
    expect(await setTechAdmin({ memberId: cast.council.id, value: true })).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
    expect(await setTechAdmin({ memberId: cast.techAdmin.id, value: false })).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
    const [admin] = await db.select().from(members).where(eq(members.id, cast.techAdmin.id));
    expect(admin?.isTechAdmin).toBe(true);
  });

  it("council can't set tier overrides", async () => {
    actAs(await viewerFor(cast.council.id));
    const res = await setTierOverride({ memberId: cast.firstYear.id, tier: "council", reason: "acting" });
    expect(res).toMatchObject({ ok: false, error: { code: "forbidden" } });
  });

  it("the last tech admin can't remove themself", async () => {
    actAs(await viewerFor(cast.techAdmin.id));
    const res = await setTechAdmin({ memberId: cast.techAdmin.id, value: false });
    expect(res).toMatchObject({ ok: false, error: { code: "conflict" } });
    if (!res.ok) expect(res.error.message).toMatch(/last tech admin/);
    const [admin] = await db.select().from(members).where(eq(members.id, cast.techAdmin.id));
    expect(admin?.isTechAdmin).toBe(true);
  });

  it("hands over: grant a second tech admin, then the first can step down (audited both ways)", async () => {
    actAs(await viewerFor(cast.techAdmin.id));
    expect((await setTechAdmin({ memberId: cast.honorable.id, value: true })).ok).toBe(true);
    expect(await audits("techadmin.grant", cast.honorable.id)).toHaveLength(1);
    expect((await setTechAdmin({ memberId: cast.techAdmin.id, value: false })).ok).toBe(true);
    expect(await audits("techadmin.revoke", cast.techAdmin.id)).toHaveLength(1);

    // Now the honorable member is the last one.
    actAs(await viewerFor(cast.honorable.id));
    expect(await setTechAdmin({ memberId: cast.honorable.id, value: false })).toMatchObject({
      ok: false,
      error: { code: "conflict" },
    });
    // Restore for the remaining tests.
    expect((await setTechAdmin({ memberId: cast.techAdmin.id, value: true })).ok).toBe(true);
  });

  it("tier overrides change the resolved tier, respect expiry, and are audited", async () => {
    actAs(await viewerFor(cast.techAdmin.id));
    const res = await setTierOverride({
      memberId: cast.firstYear2.id,
      tier: "council",
      reason: "Acting council for TechFest",
      until: "2027-02-28",
    });
    expect(res.ok).toBe(true);
    expect((await viewerFor(cast.firstYear2.id, NOW)).tier).toBe("council");
    expect((await viewerFor(cast.firstYear2.id, new Date("2027-03-01T00:00:00Z"))).tier).toBe("member");
    expect(await audits("tier.override_set", cast.firstYear2.id)).toHaveLength(1);

    expect((await setTierOverride({ memberId: cast.firstYear2.id, tier: null })).ok).toBe(true);
    expect((await viewerFor(cast.firstYear2.id)).tier).toBe("member");
    expect(await audits("tier.override_clear", cast.firstYear2.id)).toHaveLength(1);

    // Clearing again is a no-op: no second audit entry.
    expect((await setTierOverride({ memberId: cast.firstYear2.id, tier: null })).ok).toBe(true);
    expect(await audits("tier.override_clear", cast.firstYear2.id)).toHaveLength(1);
  });

  it("an override needs a reason", async () => {
    actAs(await viewerFor(cast.techAdmin.id));
    const res = await setTierOverride({ memberId: cast.firstYear2.id, tier: "core" });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.fieldErrors?.reason?.[0]).toMatch(/Say why/);
  });
});
