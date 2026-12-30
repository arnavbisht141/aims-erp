import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { awardManualBadge, recordHandover, saveHandoverItem, updateSetting } from "@/server/actions/admin";
import {
  getAdminHomeCounts,
  getHandoverState,
  getSocietyHealth,
  listAuditLog,
  listBadgesForAdmin,
} from "@/server/data/admin";
import { loadSettings } from "@/server/data/settings";
import { db } from "@/server/db";
import {
  accessRequests,
  attendanceRecords,
  auditLog,
  badges,
  memberBadges,
  members,
  meets,
  notifications,
} from "@/server/db/schema";
import { createTestDb } from "../helpers/db";
import { NOW, createCast, viewerFor, type Cast } from "../helpers/factories";
import { actAs } from "../helpers/state";

let t: Awaited<ReturnType<typeof createTestDb>>;
let cast: Cast;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  t = await createTestDb();
  cast = await createCast();
});
afterAll(async () => {
  vi.useRealTimers();
  await t.close();
});

const audits = (action: string) => db.select().from(auditLog).where(eq(auditLog.action, action));

describe("settings (settings.manage)", () => {
  it("is tech-admin only", async () => {
    actAs(await viewerFor(cast.council.id));
    expect(await updateSetting({ key: "excuseWindowDays", value: 10 })).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
  });

  it("validates each key, saves it, and audits before/after", async () => {
    actAs(await viewerFor(cast.techAdmin.id));
    expect((await updateSetting({ key: "excuseWindowDays", value: 10 })).ok).toBe(true);
    expect((await loadSettings()).excuseWindowDays).toBe(10);
    const [log] = await audits("settings.update");
    expect(log).toMatchObject({ entityId: "excuseWindowDays", before: 7, after: 10 });

    expect(await updateSetting({ key: "excuseWindowDays", value: -1 })).toMatchObject({
      ok: false,
      error: { code: "validation" },
    });
    expect(await updateSetting({ key: "rollover", value: { month: 2, day: 30 } })).toMatchObject({
      ok: false,
      error: { code: "validation" },
    });
    expect(await updateSetting({ key: "rollNoPattern", value: "([A-Z" })).toMatchObject({
      ok: false,
      error: { code: "validation" },
    });
    expect(
      await updateSetting({
        key: "meetTypes",
        value: [
          { key: "gbm", label: "GBM" },
          { key: "gbm", label: "Again" },
        ],
      }),
    ).toMatchObject({ ok: false, error: { code: "validation" } });
    // The handover checklist isn't editable from the settings page.
    expect(await updateSetting({ key: "handover" as never, value: { items: {} } })).toMatchObject({
      ok: false,
      error: { code: "validation" },
    });
  });

  it("tidies resource topics", async () => {
    actAs(await viewerFor(cast.techAdmin.id));
    expect((await updateSetting({ key: "resourceTopics", value: ["ML", " ml ", "Robotics"] })).ok).toBe(true);
    expect((await loadSettings()).resourceTopics).toEqual(["ML", "Robotics"]);
  });
});

describe("handover checklist (docs/04 §6)", () => {
  it("ticks items, records the handover in the audit log, then starts fresh with notes kept", async () => {
    actAs(await viewerFor(cast.council.id));
    expect(await saveHandoverItem({ itemId: "accounts_owned", done: true, note: "" })).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });

    actAs(await viewerFor(cast.techAdmin.id));
    expect(
      (
        await saveHandoverItem({
          itemId: "accounts_owned",
          done: true,
          note: "Vercel team owned by aims.society",
        })
      ).ok,
    ).toBe(true);
    expect((await saveHandoverItem({ itemId: "secrets_rotated", done: true, note: "" })).ok).toBe(true);
    let state = await getHandoverState(await viewerFor(cast.techAdmin.id));
    expect(state.items.accounts_owned).toEqual({ done: true, note: "Vercel team owned by aims.society" });

    expect((await recordHandover({ note: "Handed to the 2027 team" })).ok).toBe(true);
    const [log] = await audits("handover.record");
    expect(log?.entityId).toBe("2026-27");
    expect(
      (log?.after as { items: { id: string; done: boolean }[] }).items.filter((i) => i.done).map((i) => i.id),
    ).toEqual(["accounts_owned", "secrets_rotated"]);
    state = await getHandoverState(await viewerFor(cast.techAdmin.id));
    expect(state.items.accounts_owned).toEqual({ done: false, note: "Vercel team owned by aims.society" });
    expect(state.lastRecorded?.byName).toBe("Arnav Admin");
  });
});

describe("manual badges (badge.award)", () => {
  it("council awards a named shout-out: catalogue entry, badge, notification and audit", async () => {
    actAs(await viewerFor(cast.council.id));
    const res = await awardManualBadge({
      memberId: cast.firstYear.id,
      newBadgeName: "MVP of TechFest 2027",
      message: "Ran registrations solo.",
    });
    expect(res).toMatchObject({ ok: true, data: { badgeKey: "special_mvp_of_techfest_2027" } });
    const [b] = await db.select().from(badges).where(eq(badges.key, "special_mvp_of_techfest_2027"));
    expect(b).toMatchObject({ name: "MVP of TechFest 2027", kind: "manual", category: "special" });
    const [mb] = await db
      .select()
      .from(memberBadges)
      .where(and(eq(memberBadges.memberId, cast.firstYear.id), eq(memberBadges.badgeKey, b!.key)));
    expect(mb).toMatchObject({ awardedBy: cast.council.id, message: "Ran registrations solo." });
    const notes = await db
      .select()
      .from(notifications)
      .where(eq(notifications.recipientId, cast.firstYear.id));
    expect(notes.some((n) => n.title === "You earned MVP of TechFest 2027")).toBe(true);
    expect((await audits("badge.award")).some((a) => a.entityId === cast.firstYear.id)).toBe(true);

    expect(
      await awardManualBadge({ memberId: cast.firstYear.id, badgeKey: b!.key, message: "Again" }),
    ).toMatchObject({
      ok: false,
      error: { code: "conflict" },
    });
    const admin = await listBadgesForAdmin(await viewerFor(cast.council.id));
    expect(admin.recent[0]).toMatchObject({
      memberName: "Arjun Nair",
      badgeName: "MVP of TechFest 2027",
      awardedByName: "Ananya Iyer",
    });
  });

  it("needs a message, can't target yourself, and isn't for 1st years", async () => {
    actAs(await viewerFor(cast.council.id));
    const noMsg = await awardManualBadge({ memberId: cast.core.id, badgeKey: "special", message: " " });
    expect(noMsg.ok).toBe(false);
    if (!noMsg.ok) expect(noMsg.error.fieldErrors?.message?.[0]).toMatch(/why they earned it/);
    expect(
      await awardManualBadge({ memberId: cast.council.id, badgeKey: "special", message: "me!" }),
    ).toMatchObject({ ok: false, error: { code: "forbidden" } });
    // Automatic badges can't be handed out by hand.
    expect(
      await awardManualBadge({ memberId: cast.core.id, badgeKey: "showed_up", message: "x" }),
    ).toMatchObject({ ok: false, error: { code: "validation" } });
    actAs(await viewerFor(cast.firstYear.id));
    expect(
      await awardManualBadge({ memberId: cast.core.id, badgeKey: "special", message: "Nice" }),
    ).toMatchObject({ ok: false, error: { code: "forbidden" } });
  });
});

describe("audit log, health and home counts", () => {
  it("audit log is council-only and filters by action", async () => {
    const res = await listAuditLog(await viewerFor(cast.council.id), { action: "settings.update" });
    expect(res.rows.length).toBeGreaterThan(0);
    expect(res.rows.every((r) => r.action === "settings.update")).toBe(true);
    expect(res.actions).toContain("handover.record");
    await expect(listAuditLog(await viewerFor(cast.core.id))).rejects.toThrow();
    await expect(listAuditLog(await viewerFor(cast.honorable.id))).rejects.toThrow();
  });

  it("audit log narrows to one target and names the member it's about", async () => {
    const all = await listAuditLog(await viewerFor(cast.council.id), { action: "badge.award" });
    const target = all.rows[0]!;
    expect(target.entityType).toBe("member");
    const one = await listAuditLog(await viewerFor(cast.council.id), {
      entity: "member",
      target: target.entityId!,
    });
    expect(one.rows.length).toBeGreaterThan(0);
    expect(one.rows.every((r) => r.entityId === target.entityId)).toBe(true);
    expect(one.rows[0]?.targetName).toBe(target.targetName);
    expect(target.targetName).toBeTruthy();
    const system = await listAuditLog(await viewerFor(cast.council.id), { actor: "system" });
    expect(system.rows.every((r) => r.actorId === null)).toBe(true);
  });

  it("society health counts weekly actives by year and averages attendance, aggregates only", async () => {
    await db
      .update(members)
      .set({ lastSeenAt: new Date(NOW.getTime() - 86_400_000) })
      .where(eq(members.id, cast.firstYear.id));
    await db
      .update(members)
      .set({ lastSeenAt: new Date(NOW.getTime() - 30 * 86_400_000) })
      .where(eq(members.id, cast.firstYear2.id));
    const [meet] = await db
      .insert(meets)
      .values({
        title: "GBM",
        type: "gbm",
        mode: "offline",
        startsAt: new Date(NOW.getTime() - 86_400_000),
        endsAt: NOW,
        audience: { kind: "all" },
      })
      .returning();
    await db.insert(attendanceRecords).values([
      { meetId: meet!.id, memberId: cast.firstYear.id, status: "present", source: "manual" },
      { meetId: meet!.id, memberId: cast.firstYear2.id, status: "absent", source: "manual" },
    ]);
    const health = await getSocietyHealth(await viewerFor(cast.council.id), NOW);
    expect(health.byYear.find((y) => y.year === 1)).toMatchObject({ active: 1 });
    expect(health.weeklyActive).toBe(1);
    expect(health.meetsThisMonth).toBe(1);
    expect(health.attendance).toEqual({ average: 0.5, meets: 1 });
    expect(JSON.stringify(health)).not.toContain(cast.firstYear.id);
    await expect(getSocietyHealth(await viewerFor(cast.firstYear.id))).rejects.toThrow();
  });

  it("home counts pending access requests for tech admins only", async () => {
    await db
      .insert(accessRequests)
      .values({ name: "Pending Person", email: "pending.person@example.com", gradYear: 2030 });
    expect(await getAdminHomeCounts(await viewerFor(cast.techAdmin.id))).toEqual({ accessRequests: 1 });
    expect(await getAdminHomeCounts(await viewerFor(cast.council.id))).toBeNull();
  });
});
