import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { completeOnboarding, updateProfile } from "@/server/actions/people";
import { getProfile, listPeople } from "@/server/data/people";
import { db } from "@/server/db";
import { attendanceRecords, auditLog, meets, memberBadges, members, memberSkills } from "@/server/db/schema";
import { createTestDb } from "../helpers/db";
import { createCast, createMember, viewerFor, type Cast } from "../helpers/factories";
import { actAs } from "../helpers/state";

let t: Awaited<ReturnType<typeof createTestDb>>;
let cast: Cast;

beforeAll(async () => {
  t = await createTestDb();
  cast = await createCast();
  await db
    .update(members)
    .set({ phone: "+919876543210", phoneVisible: false, openToCollab: true })
    .where(eq(members.id, cast.core.id));
  await db
    .update(members)
    .set({ phone: "+919999999999", phoneVisible: true })
    .where(eq(members.id, cast.council.id));
  await db.insert(memberSkills).values([
    { memberId: cast.core.id, label: "PyTorch" },
    { memberId: cast.council.id, label: "PyTorch" },
    { memberId: cast.firstYear.id, label: "Python" },
  ]);
  // Private data that must never leak through the people DAL.
  const [meet] = await db
    .insert(meets)
    .values({
      title: "GBM",
      type: "gbm",
      mode: "offline",
      startsAt: new Date(),
      endsAt: new Date(),
      audience: { kind: "all" },
    })
    .returning();
  await db.insert(attendanceRecords).values({
    meetId: meet!.id,
    memberId: cast.core.id,
    status: "absent",
    source: "manual",
    excuseStatus: "pending",
    excuseReason: "medical appointment",
  });
});
afterAll(() => t.close());

describe("people directory privacy (docs/03 §5.1)", () => {
  it("every tier can browse everyone active, never inactive members", async () => {
    const inactive = await createMember({ name: "Gone Person", status: "inactive" });
    for (const who of [cast.firstYear, cast.core, cast.council, cast.honorable]) {
      const people = await listPeople(await viewerFor(who.id));
      const ids = people.map((p) => p.id);
      expect(ids).toContain(cast.alumni.id);
      expect(ids).not.toContain(inactive.id);
    }
  });

  it("finds 'PyTorch + open to collaborate' (module 01 acceptance)", async () => {
    const people = await listPeople(await viewerFor(cast.firstYear.id), {
      skills: ["pytorch"],
      collab: true,
    });
    expect(people.map((p) => p.id)).toEqual([cast.core.id]);
  });

  it("filters by derived tier", async () => {
    const people = await listPeople(await viewerFor(cast.firstYear.id), { tier: "council" });
    expect(people.map((p) => p.id)).toEqual([cast.council.id]);
  });

  it("profiles show email and roll number to all, phone only when opted in", async () => {
    const v = await viewerFor(cast.firstYear.id);
    const hidden = await getProfile(v, cast.core.id);
    expect(hidden?.email).toBe(cast.core.email);
    expect(hidden?.phone).toBeNull();
    const shown = await getProfile(v, cast.council.id);
    expect(shown?.phone).toBe("+919999999999");
    const self = await getProfile(await viewerFor(cast.core.id), cast.core.id);
    expect(self?.phone).toBe("+919876543210");
  });

  it("profiles never contain attendance, excuse or learning data", async () => {
    for (const who of [cast.firstYear, cast.council, cast.techAdmin]) {
      const profile = await getProfile(await viewerFor(who.id), cast.core.id);
      const raw = JSON.stringify(profile).toLowerCase();
      expect(raw).not.toContain("medical");
      expect(raw).not.toContain("excuse");
      expect(raw).not.toContain("attendance");
      expect(Object.keys(profile!)).not.toEqual(
        expect.arrayContaining(["attendance", "learning", "progress"]),
      );
    }
  });

  it("shows specific roles held", async () => {
    const p = await getProfile(await viewerFor(cast.firstYear.id), cast.attendanceManager.id);
    expect(p?.roles.map((r) => r.key)).toEqual(["attendance_manager"]);
  });
});

describe("profile actions", () => {
  const base = { name: "Arjun N", skills: ["Python", "python", " SQL "], interests: [], links: [] };

  it("lets members edit their own profile and dedupes skills case-insensitively", async () => {
    actAs(await viewerFor(cast.firstYear.id));
    const res = await updateProfile({
      ...base,
      bio: "Hi",
      links: [{ platform: "github", url: "https://github.com/arjun" }],
    });
    expect(res.ok).toBe(true);
    const skills = await db.select().from(memberSkills).where(eq(memberSkills.memberId, cast.firstYear.id));
    expect(skills.map((s) => s.label).sort()).toEqual(["Python", "SQL"]);
  });

  it("refuses to edit someone else's profile unless tech admin (403)", async () => {
    actAs(await viewerFor(cast.council.id));
    const res = await updateProfile({ ...base, memberId: cast.firstYear.id });
    expect(res).toMatchObject({ ok: false, error: { code: "forbidden" } });
  });

  it("tech admin edits are audited", async () => {
    actAs(await viewerFor(cast.techAdmin.id));
    const res = await updateProfile({ ...base, name: "Arjun Nair", memberId: cast.firstYear.id });
    expect(res.ok).toBe(true);
    const logs = await db.select().from(auditLog).where(eq(auditLog.entityId, cast.firstYear.id));
    expect(logs.some((l) => l.action === "profile.admin_edit")).toBe(true);
  });

  it("validates with friendly messages", async () => {
    actAs(await viewerFor(cast.firstYear.id));
    const res = await updateProfile({
      ...base,
      name: "  ",
      skills: [],
      links: [{ platform: "github", url: "github.com/x" }],
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.fieldErrors?.name?.[0]).toBe("Enter your display name.");
      expect(res.error.fieldErrors?.skills?.[0]).toBe("Add at least one skill.");
      expect(res.error.fieldErrors?.links?.[0]).toMatch(/https/);
    }
  });

  it("onboarding stamps onboardedAt and awards First Steps once", async () => {
    const newbie = await createMember({ name: "Nia Joiner", onboarded: false });
    actAs(await viewerFor(newbie.id));
    expect((await completeOnboarding(base)).ok).toBe(true);
    expect((await completeOnboarding(base)).ok).toBe(true);
    const [m] = await db.select().from(members).where(eq(members.id, newbie.id));
    expect(m?.onboardedAt).not.toBeNull();
    const awarded = await db.select().from(memberBadges).where(eq(memberBadges.memberId, newbie.id));
    expect(awarded.map((b) => b.badgeKey)).toEqual(["first_steps"]);
  });

  it("rejects actions with no session", async () => {
    actAs(null);
    expect(await updateProfile(base)).toMatchObject({ ok: false, error: { code: "unauthenticated" } });
  });
});
