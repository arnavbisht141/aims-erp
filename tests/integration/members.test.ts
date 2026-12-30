import { randomUUID } from "node:crypto";
import { and, count, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  addMember,
  addMemberEmail,
  decideAccessRequest,
  grantRole,
  importMembers,
  makePrimaryEmail,
  removeMemberEmail,
  saveRoleDefinition,
  setMemberStatus,
  updateMember,
} from "@/server/actions/admin";
import { findAllowlistedMember } from "@/server/auth/allowlist";
import { loadViewerForMember } from "@/server/authz/load-viewer";
import { getAdminMember, listAccessRequests, listAdminMembers, listMemberImports } from "@/server/data/admin";
import { db } from "@/server/db";
import {
  accessRequests,
  auditLog,
  memberEmails,
  memberImports,
  members,
  session,
  user,
} from "@/server/db/schema";
import { createTestDb } from "../helpers/db";
import { NOW, createCast, createMember, viewerFor, type Cast } from "../helpers/factories";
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
const emailsOf = (memberId: string) =>
  db.select().from(memberEmails).where(eq(memberEmails.memberId, memberId));

/** A Better Auth login (user) with sessions, as Google sign-in would create. */
async function login(memberId: string, email: string, sessions = 1) {
  const userId = randomUUID();
  await db.insert(user).values({ id: userId, name: "x", email, emailVerified: true, memberId });
  for (let i = 0; i < sessions; i++) {
    await db.insert(session).values({
      id: randomUUID(),
      token: randomUUID(),
      userId,
      expiresAt: new Date(NOW.getTime() + 86_400_000),
    });
  }
  return userId;
}

describe("adding members (allowlist)", () => {
  it("creates the member with lowercased emails, primary first, and audits it", async () => {
    actAs(await viewerFor(cast.techAdmin.id));
    const res = await addMember({
      name: "Tara Bose",
      email: " Tara.Bose@Example.com ",
      altEmails: ["tara@dtu.example.com", "TARA.BOSE@example.com"],
      gradYear: 2030,
      rollNo: "2k26 / co / 101",
      phone: "98765 43210",
      title: "",
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const emails = await emailsOf(res.data.id);
    expect(emails.map((e) => [e.email, e.isPrimary]).sort()).toEqual([
      ["tara.bose@example.com", true],
      ["tara@dtu.example.com", false],
    ]);
    const [m] = await db.select().from(members).where(eq(members.id, res.data.id));
    expect(m).toMatchObject({ rollNo: "2K26/CO/101", phone: "+919876543210", status: "active", title: null });
    expect((await findAllowlistedMember("tara@dtu.example.com"))?.memberId).toBe(res.data.id);
    expect((await audits("member.create")).some((a) => a.entityId === res.data.id)).toBe(true);
  });

  it("refuses an email that's already on the list, and says whose it is", async () => {
    actAs(await viewerFor(cast.techAdmin.id));
    const res = await addMember({ name: "Dup", email: cast.firstYear.email, altEmails: [], gradYear: 2030 });
    expect(res).toMatchObject({ ok: false, error: { code: "conflict" } });
    if (!res.ok) expect(res.error.message).toContain("Arjun Nair");
  });

  it("marks graduates as alumni straight away", async () => {
    actAs(await viewerFor(cast.techAdmin.id));
    const res = await addMember({
      name: "Old Timer",
      email: "old.timer@example.com",
      altEmails: [],
      gradYear: 2024,
    });
    const [m] = await db
      .select()
      .from(members)
      .where(eq(members.id, res.ok ? res.data.id : ""));
    expect(m?.status).toBe("alumni");
  });

  it("is tech-admin only: council gets a 403", async () => {
    actAs(await viewerFor(cast.council.id));
    expect(
      await addMember({ name: "Nope", email: "nope@example.com", altEmails: [], gradYear: 2030 }),
    ).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
    await expect(listAdminMembers(await viewerFor(cast.council.id))).rejects.toThrow();
  });

  it("edits grad year and title, flips status with the year, and audits only what changed", async () => {
    const m = await createMember({ name: "Year Fix", tier: "member" });
    actAs(await viewerFor(cast.techAdmin.id));
    expect(
      (await updateMember({ memberId: m.id, name: "Year Fix", gradYear: 2026, title: "Lateral entry" })).ok,
    ).toBe(true);
    const [row] = await db.select().from(members).where(eq(members.id, m.id));
    expect(row).toMatchObject({ gradYear: 2026, status: "alumni", title: "Lateral entry" });
    const [log] = (await audits("member.update")).filter((a) => a.entityId === m.id);
    expect(log?.before).toEqual({ gradYear: 2030, title: null, status: "active" });
  });
});

describe("alternate emails", () => {
  it("adds, promotes and removes emails; removing one deletes that Google login and its sessions", async () => {
    const m = await createMember({ name: "Two Accounts" });
    actAs(await viewerFor(cast.techAdmin.id));
    expect((await addMemberEmail({ memberId: m.id, email: "Two.Personal@Gmail.example" })).ok).toBe(true);
    const userId = await login(m.id, "two.personal@gmail.example", 2);

    expect((await makePrimaryEmail({ memberId: m.id, email: "two.personal@gmail.example" })).ok).toBe(true);
    expect((await emailsOf(m.id)).find((e) => e.isPrimary)?.email).toBe("two.personal@gmail.example");

    const res = await removeMemberEmail({ memberId: m.id, email: "two.personal@gmail.example" });
    expect(res).toMatchObject({ ok: true, data: { loginsRemoved: 1 } });
    expect(await db.select().from(user).where(eq(user.id, userId))).toHaveLength(0);
    expect(await db.select().from(session).where(eq(session.userId, userId))).toHaveLength(0);
    expect(await findAllowlistedMember("two.personal@gmail.example")).toBeNull();
    // The remaining email became primary again.
    expect((await emailsOf(m.id)).map((e) => [e.email, e.isPrimary])).toEqual([[m.email, true]]);
    expect((await audits("member.email_remove")).some((a) => a.entityId === m.id)).toBe(true);
  });

  it("won't remove a member's last email", async () => {
    const m = await createMember({ name: "Only One" });
    actAs(await viewerFor(cast.techAdmin.id));
    expect(await removeMemberEmail({ memberId: m.id, email: m.email })).toMatchObject({
      ok: false,
      error: { code: "conflict" },
    });
  });
});

describe("deactivation (03 §7.6, module 11 acceptance)", () => {
  it("signs the member out everywhere in one request and blocks their viewer", async () => {
    const m = await createMember({ name: "Leaving Soon" });
    const u1 = await login(m.id, m.email, 2);
    const u2 = await login(m.id, "leaving.personal@example.com", 1);
    const other = await login(cast.firstYear.id, cast.firstYear.email, 1);
    actAs(await viewerFor(cast.techAdmin.id));

    const res = await setMemberStatus({ memberId: m.id, status: "inactive" });
    expect(res).toMatchObject({ ok: true, data: { status: "inactive", sessionsEnded: 3 } });
    for (const u of [u1, u2])
      expect(await db.select().from(session).where(eq(session.userId, u))).toHaveLength(0);
    expect(await db.select().from(session).where(eq(session.userId, other))).toHaveLength(1);
    expect(await loadViewerForMember(u1, m.id, NOW)).toBeNull();
    const [log] = (await audits("member.deactivate")).filter((a) => a.entityId === m.id);
    expect(log?.after).toEqual({ status: "inactive", sessionsEnded: 3 });

    expect((await setMemberStatus({ memberId: m.id, status: "active" })).ok).toBe(true);
    expect(await loadViewerForMember(u1, m.id, NOW)).not.toBeNull();
    expect((await audits("member.reactivate")).some((a) => a.entityId === m.id)).toBe(true);
  });

  it("you can't deactivate yourself", async () => {
    actAs(await viewerFor(cast.techAdmin.id));
    expect(await setMemberStatus({ memberId: cast.techAdmin.id, status: "inactive" })).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
  });

  it("someone holding members.manage through a role can't deactivate a tech admin", async () => {
    actAs(await viewerFor(cast.techAdmin.id));
    expect(
      (
        await saveRoleDefinition({
          mode: "create",
          key: "roster_keeper",
          label: "Roster keeper",
          permissions: ["members.manage"],
        })
      ).ok,
    ).toBe(true);
    expect(
      (await grantRole({ memberId: cast.council.id, roleKey: "roster_keeper", expiry: "rollover" })).ok,
    ).toBe(true);
    actAs(await viewerFor(cast.council.id));
    expect(await setMemberStatus({ memberId: cast.techAdmin.id, status: "inactive" })).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
  });
});

describe("CSV import (docs/modules/11)", () => {
  const header = "name,email,alt_emails,grad_year,roll_no,phone,title";

  it("dry run writes nothing and shows creates, updates and per-row errors", async () => {
    actAs(await viewerFor(cast.techAdmin.id));
    const [before] = await db.select({ n: count() }).from(members);
    const csv = [
      header,
      "Neha Rao,neha.rao@example.com,neha@dtu.example.com,2030,2K26/EC/011,,",
      `Arjun Nair,${cast.firstYear.email},,2030,,9876500000,Design lead`,
      "Broken Row,not-an-email,,20x0,,,",
    ].join("\n");
    const res = await importMembers({ csv, commit: false });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.counts).toEqual({ create: 1, update: 1, unchanged: 0, error: 1 });
    expect(res.data.rows[1]?.changes.map((c) => c.field)).toEqual(["phone", "title"]);
    expect(res.data.rows[2]?.errors.join(" ")).toMatch(/isn't a valid email.*Grad year/);
    const [after] = await db.select({ n: count() }).from(members);
    expect(after?.n).toBe(before?.n);
  });

  it("won't commit while any row is invalid, unless asked to import the valid rows only", async () => {
    actAs(await viewerFor(cast.techAdmin.id));
    const csv = [
      header,
      "Neha Rao,neha.rao@example.com,neha@dtu.example.com,2030,2K26/EC/011,,",
      "Broken,bad,,2030,,,",
    ].join("\n");
    expect(await importMembers({ csv, commit: true })).toMatchObject({
      ok: false,
      error: { code: "validation" },
    });
    expect(await findAllowlistedMember("neha.rao@example.com")).toBeNull();

    const res = await importMembers({ csv, fileName: "roster.csv", commit: true, validOnly: true });
    expect(res).toMatchObject({ ok: true, data: { committed: true, counts: { create: 1, error: 1 } } });
    const neha = await findAllowlistedMember("neha@dtu.example.com");
    expect(neha).not.toBeNull();
    const [log] = await audits("members.import");
    expect(log?.after).toMatchObject({
      create: 1,
      update: 0,
      error: 1,
      validOnly: true,
      fileName: "roster.csv",
    });

    // Module 11: each import keeps its raw text, a result summary and who ran it.
    const [run] = await listMemberImports(await viewerFor(cast.techAdmin.id));
    expect(run).toMatchObject({
      fileName: "roster.csv",
      validOnly: true,
      byName: cast.techAdmin.name,
      summary: { create: 1, error: 1, rows: 2 },
    });
    expect(log?.entityId).toBe(run?.id);
    const [raw] = await db.select().from(memberImports).where(eq(memberImports.id, run!.id));
    expect(raw?.rawText).toBe(csv);
    const plainCouncil = await createMember({ name: "Plain Council Two", tier: "council" });
    await expect(listMemberImports(await viewerFor(plainCouncil.id))).rejects.toThrow();
  });

  it("upserts by email: re-importing updates and never duplicates", async () => {
    actAs(await viewerFor(cast.techAdmin.id));
    const csv = [
      header,
      `"Rao, Neha",NEHA.RAO@example.com,"neha@dtu.example.com; neha.personal@example.com",2030,,,Social media`,
    ].join("\r\n");
    const [before] = await db.select({ n: count() }).from(members);
    const res = await importMembers({ csv, commit: true });
    expect(res).toMatchObject({ ok: true, data: { counts: { create: 0, update: 1 } } });
    const [after] = await db.select({ n: count() }).from(members);
    expect(after?.n).toBe(before?.n);
    const neha = await findAllowlistedMember("neha.personal@example.com");
    const [row] = await db.select().from(members).where(eq(members.id, neha!.memberId));
    expect(row).toMatchObject({ name: "Rao, Neha", title: "Social media", rollNo: "2K26/EC/011" });
    expect(await emailsOf(neha!.memberId)).toHaveLength(3);

    const again = await importMembers({ csv, commit: false });
    expect(again.ok && again.data.counts).toEqual({ create: 0, update: 0, unchanged: 1, error: 0 });
  });

  it("flags emails that belong to two different members, and taken roll numbers", async () => {
    actAs(await viewerFor(cast.techAdmin.id));
    await db.update(members).set({ rollNo: "2K25/CO/001" }).where(eq(members.id, cast.core.id));
    const csv = [
      header,
      `Mixed Up,${cast.firstYear.email},${cast.firstYear2.email},2030,,,`,
      "Roll Clash,roll.clash@example.com,,2030,2K25/CO/001,,",
    ].join("\n");
    const res = await importMembers({ csv, commit: false });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.rows[0]?.errors[0]).toMatch(/different members: Arjun Nair and Sara Khan/);
    expect(res.data.rows[1]?.errors[0]).toMatch(/2K25\/CO\/001 already belongs to Dev Khanna/);
  });

  it("reports a broken header as a file error", async () => {
    actAs(await viewerFor(cast.techAdmin.id));
    const res = await importMembers({ csv: "full name,mail\nA,b@example.com", commit: false });
    expect(res.ok && res.data.fileErrors[0]).toMatch(/header/);
  });
});

describe("access requests (docs/04 §3)", () => {
  async function request(email: string, gradYear: number | null = 2030) {
    const [r] = await db.insert(accessRequests).values({ name: "Asha Verma", email, gradYear }).returning();
    return r!;
  }

  it("approving creates the member and allowlists the email in one go, audited", async () => {
    const req = await request("asha.verma@example.com");
    actAs(await viewerFor(cast.techAdmin.id));
    expect((await listAccessRequests(await viewerFor(cast.techAdmin.id))).pending.map((p) => p.id)).toContain(
      req.id,
    );
    const res = await decideAccessRequest({ id: req.id, decision: "approve" });
    expect(res).toMatchObject({ ok: true, data: { status: "approved", emailed: true } });
    const listed = await findAllowlistedMember("asha.verma@example.com");
    expect(listed).toMatchObject({ status: "active", name: "Asha Verma" });
    const [row] = await db.select().from(accessRequests).where(eq(accessRequests.id, req.id));
    expect(row).toMatchObject({ status: "approved", decidedBy: cast.techAdmin.id });
    expect((await audits("access_request.approve")).some((a) => a.entityId === req.id)).toBe(true);
    expect(await decideAccessRequest({ id: req.id, decision: "decline" })).toMatchObject({
      ok: false,
      error: { code: "conflict" },
    });
  });

  it("needs a grad year to approve, and declining is audited", async () => {
    const req = await request("no.year@example.com", null);
    actAs(await viewerFor(cast.techAdmin.id));
    const res = await decideAccessRequest({ id: req.id, decision: "approve" });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.fieldErrors?.gradYear?.[0]).toMatch(/graduation year/);
    expect((await decideAccessRequest({ id: req.id, decision: "decline" })).ok).toBe(true);
    expect(await findAllowlistedMember("no.year@example.com")).toBeNull();
    expect((await audits("access_request.decline")).some((a) => a.entityId === req.id)).toBe(true);
  });

  it("adding someone by hand settles their pending request", async () => {
    const req = await request("hand.added@example.com");
    actAs(await viewerFor(cast.techAdmin.id));
    expect(
      (
        await addMember({
          name: "Hand Added",
          email: "hand.added@example.com",
          altEmails: [],
          gradYear: 2030,
        })
      ).ok,
    ).toBe(true);
    const [row] = await db
      .select()
      .from(accessRequests)
      .where(and(eq(accessRequests.id, req.id)));
    expect(row?.status).toBe("approved");
  });

  it("is tech-admin only", async () => {
    const req = await request("council.try@example.com");
    const council = await createMember({ name: "Plain Council", tier: "council" });
    actAs(await viewerFor(council.id));
    expect(await decideAccessRequest({ id: req.id, decision: "approve" })).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
  });
});

describe("admin member detail", () => {
  it("shows logins and live sessions to a tech admin", async () => {
    const m = await createMember({ name: "Detail Person" });
    await login(m.id, m.email, 2);
    const detail = await getAdminMember(await viewerFor(cast.techAdmin.id), m.id);
    expect(detail).toMatchObject({
      logins: 1,
      activeSessions: 2,
      emails: [{ email: m.email, isPrimary: true }],
    });
    await expect(getAdminMember(await viewerFor(cast.firstYear.id), m.id)).rejects.toThrow();
  });
});
