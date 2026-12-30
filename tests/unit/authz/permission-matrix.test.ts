import { describe, expect, it } from "vitest";
import { buildViewer, canDefineRole, canGrantRole, type ViewerMember } from "@/server/authz/access";
import {
  ADMIN_ONLY,
  PERMISSIONS,
  STARTER_ROLES,
  TIER_GRANTS,
  type Permission,
} from "@/server/authz/permissions";
import type { Tier } from "@/lib/tiers";

/**
 * docs/03-rbac.md §4, transcribed cell by cell. Y = granted by tier, R = only via a specific role,
 * - = not granted. If the doc table changes, this table changes in the same PR.
 */
type Cell = "Y" | "R" | "-";
const MATRIX: [Permission, Cell, Cell, Cell, Cell][] = [
  //                               member core council honorable
  ["people.view", "Y", "Y", "Y", "Y"],
  ["profile.edit_own", "Y", "Y", "Y", "Y"],
  ["meet.view", "Y", "Y", "Y", "Y"],
  ["meet.create", "R", "R", "Y", "-"],
  ["meet.manage_any", "R", "R", "Y", "-"],
  ["attendance.view_own", "Y", "Y", "Y", "Y"],
  ["attendance.view_all", "R", "Y", "Y", "Y"],
  ["attendance.record", "R", "R", "Y", "-"],
  ["attendance.excuse_submit", "Y", "Y", "Y", "Y"],
  ["attendance.excuse_review", "R", "R", "Y", "-"],
  ["attendance.excuse_view_reason", "R", "-", "Y", "Y"],
  ["minutes.write", "R", "R", "Y", "-"],
  ["project.view", "Y", "Y", "Y", "Y"],
  ["project.propose", "Y", "Y", "Y", "Y"],
  ["project.view_proposals", "-", "Y", "Y", "Y"],
  ["project.approve", "-", "-", "Y", "-"],
  ["project.create_assigned", "-", "-", "Y", "-"],
  ["project.manage_any", "-", "-", "Y", "-"],
  ["project.mentor", "-", "-", "Y", "Y"],
  ["project.request_join", "Y", "Y", "Y", "Y"],
  ["collab.post", "Y", "Y", "Y", "Y"],
  ["showcase.publish_public", "-", "-", "Y", "-"],
  ["opportunity.post", "Y", "Y", "Y", "Y"],
  ["opportunity.moderate", "R", "R", "Y", "-"],
  ["opportunity.view_applications", "-", "-", "Y", "Y"],
  ["resource.suggest", "Y", "Y", "Y", "Y"],
  ["resource.review", "R", "R", "Y", "-"],
  ["resource.assign", "R", "Y", "Y", "-"],
  ["resource.manage_categories", "R", "-", "Y", "-"],
  ["learning.view_all", "-", "Y", "Y", "Y"],
  ["learning.manage", "-", "Y", "Y", "-"],
  ["task.create", "-", "Y", "Y", "-"],
  ["task.view_all", "-", "-", "Y", "Y"],
  ["task.manage_any", "-", "-", "Y", "-"],
  ["poll.vote", "Y", "Y", "Y", "Y"],
  ["poll.create", "R", "R", "Y", "-"],
  ["poll.manage_any", "R", "R", "Y", "-"],
  ["poll.view_live_results", "-", "-", "Y", "Y"],
  ["announcement.post", "R", "R", "Y", "-"],
  ["event.view", "Y", "Y", "Y", "Y"],
  ["event.manage", "R", "R", "Y", "-"],
  ["event.volunteer", "Y", "Y", "Y", "Y"],
  ["content.view", "Y", "Y", "Y", "Y"],
  ["content.manage", "R", "R", "Y", "-"],
  ["comment.post", "Y", "Y", "Y", "Y"],
  ["comment.moderate", "-", "-", "Y", "-"],
  ["badge.award", "-", "-", "Y", "-"],
  ["badge.manage_catalog", "-", "-", "Y", "-"],
  ["roles.grant", "-", "-", "Y", "-"],
  ["roles.define", "-", "-", "Y", "-"],
  ["audit.view", "-", "-", "Y", "-"],
  ["members.manage", "-", "-", "-", "-"],
  ["tier.override", "-", "-", "-", "-"],
  ["techadmin.manage", "-", "-", "-", "-"],
  ["settings.manage", "-", "-", "-", "-"],
  ["data.import", "-", "-", "-", "-"],
];

const TIER_COLS: Tier[] = ["member", "core", "council", "honorable"];
const NOW = new Date("2026-12-30T06:30:00Z");
const GRAD: Record<Tier, number> = { member: 2030, core: 2029, council: 2028, honorable: 2027 };

function member(tier: Tier, extra: Partial<ViewerMember> = {}): ViewerMember {
  return {
    id: `m-${tier}`,
    name: tier,
    avatarUrl: null,
    gradYear: GRAD[tier],
    status: "active",
    isTechAdmin: false,
    tierOverride: null,
    tierOverrideUntil: null,
    onboardedAt: NOW,
    ...extra,
  };
}

const viewer = (tier: Tier, grants: { roleKey: string; permissions: string[] }[] = [], admin = false) =>
  buildViewer(
    "u",
    member(tier, { isTechAdmin: admin }),
    grants.map((g) => ({ ...g, expiresAt: null, revokedAt: null })),
    NOW,
    { month: 8, day: 1 },
  )!;

describe("permission matrix (docs/03 §4)", () => {
  it("covers every permission in the catalogue exactly once", () => {
    expect(MATRIX.map((r) => r[0]).sort()).toEqual([...PERMISSIONS].sort());
  });

  it.each(TIER_COLS.map((t, i) => [t, i] as const))("tier %s gets exactly its ✅ cells", (tier, col) => {
    const expected = MATRIX.filter((r) => r[col + 1] === "Y")
      .map((r) => r[0])
      .sort();
    expect([...TIER_GRANTS[tier]].sort()).toEqual(expected);
    expect([...viewer(tier).permissions].sort()).toEqual(expected);
  });

  it("every R cell is reachable through at least one starter role", () => {
    const fromRoles = new Set(STARTER_ROLES.flatMap((r) => r.permissions));
    for (const row of MATRIX) {
      if (row.slice(1).includes("R")) expect(fromRoles.has(row[0]), row[0]).toBe(true);
    }
  });

  it("admin-only permissions are not granted by any tier or starter role", () => {
    for (const p of ADMIN_ONLY) {
      for (const t of TIER_COLS) expect(TIER_GRANTS[t].has(p)).toBe(false);
      for (const r of STARTER_ROLES) expect(r.permissions).not.toContain(p);
    }
  });

  it("starter roles match docs/03 §3", () => {
    const byKey = Object.fromEntries(STARTER_ROLES.map((r) => [r.key, [...r.permissions].sort()]));
    expect(byKey).toEqual({
      attendance_manager: [
        "attendance.excuse_review",
        "attendance.excuse_view_reason",
        "attendance.record",
        "attendance.view_all",
        "meet.create",
        "meet.manage_any",
      ],
      reel_manager: ["content.manage"],
      event_organizer: ["event.manage", "meet.create", "task.create"],
      resource_curator: ["resource.assign", "resource.manage_categories", "resource.review"],
      opportunity_curator: ["opportunity.moderate"],
      poll_manager: ["poll.create", "poll.manage_any"],
      announcer: ["announcement.post"],
      minutes_keeper: ["minutes.write"],
    });
  });

  it.each(STARTER_ROLES.map((r) => [r.key, r] as const))(
    "a 1st year with %s gains exactly its permissions",
    (_k, role) => {
      const v = viewer("member", [{ roleKey: role.key, permissions: role.permissions }]);
      const expected = new Set([...TIER_GRANTS.member, ...role.permissions]);
      expect([...v.permissions].sort()).toEqual([...expected].sort());
      expect(v.roleKeys).toEqual([role.key]);
    },
  );

  it("the tech admin has every permission regardless of year", () => {
    const v = viewer("member", [], true);
    expect([...v.permissions].sort()).toEqual([...PERMISSIONS].sort());
  });

  it("ignores expired and revoked grants, and unknown permission strings", () => {
    const v = buildViewer(
      "u",
      member("member"),
      [
        { roleKey: "a", permissions: ["poll.create"], expiresAt: new Date("2026-12-01"), revokedAt: null },
        {
          roleKey: "b",
          permissions: ["announcement.post"],
          expiresAt: null,
          revokedAt: new Date("2026-12-01"),
        },
        {
          roleKey: "c",
          permissions: ["not.a.permission", "content.manage"],
          expiresAt: null,
          revokedAt: null,
        },
      ],
      NOW,
      { month: 8, day: 1 },
    )!;
    expect(v.permissions.has("poll.create")).toBe(false);
    expect(v.permissions.has("announcement.post")).toBe(false);
    expect(v.permissions.has("content.manage")).toBe(true);
    expect(v.roleKeys).toEqual(["c"]);
  });

  it("inactive members get no viewer at all", () => {
    expect(
      buildViewer("u", member("council", { status: "inactive" }), [], NOW, { month: 8, day: 1 }),
    ).toBeNull();
  });

  it("graduated members are honorable alumni", () => {
    const v = buildViewer("u", member("honorable", { gradYear: 2025 }), [], NOW, { month: 8, day: 1 })!;
    expect(v.tier).toBe("honorable");
    expect(v.status).toBe("alumni");
    expect(v.yearOfStudy).toBeNull();
  });
});

describe("escalation invariants (docs/03 §7)", () => {
  const council = viewer("council");
  const core = viewer("core");
  const admin = viewer("member", [], true);

  it("council can define roles only from permissions they hold", () => {
    expect(canDefineRole(council, ["attendance.record", "content.manage"])).toBe(true);
  });
  it("nobody but a tech admin can put admin-only permissions in a role", () => {
    for (const p of ADMIN_ONLY) {
      expect(canDefineRole(council, [p])).toBe(false);
      expect(canDefineRole(admin, [p])).toBe(true);
    }
  });
  it("core cannot define or grant roles at all", () => {
    expect(canDefineRole(core, ["poll.vote"])).toBe(false);
    expect(canGrantRole(core, ["poll.vote"])).toBe(false);
  });
  it("a role-holder can't escalate by granting a role with permissions they lack", () => {
    // A council member who somehow lacks a permission can't grant it.
    const limited = {
      ...council,
      permissions: new Set([...council.permissions].filter((p) => p !== "content.manage")),
    };
    expect(canGrantRole(limited, ["content.manage"])).toBe(false);
    expect(canGrantRole(council, ["content.manage", "attendance.record"])).toBe(true);
  });
  it("rejects unknown permission keys in definitions", () => {
    expect(canDefineRole(admin, ["root.everything"])).toBe(false);
  });
});
