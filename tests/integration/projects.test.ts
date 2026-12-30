import { and, count, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  addMilestone,
  completeProject,
  createAssignedProject,
  decideJoinRequest,
  decideProposal,
  handOverLead,
  importProjects,
  joinAsMentor,
  leaveProject,
  postProjectUpdate,
  proposeProject,
  requestToJoin,
  saveOpenRole,
  setOpenRoleStatus,
  setProjectPublic,
  updateProject,
} from "@/server/actions/projects";
import type { ActionResult } from "@/server/actions/_action";
import {
  canViewProjectById,
  getProject,
  getProjectHomeItems,
  getProjectTabCounts,
  getRecentShippedProjects,
  listProjects,
} from "@/server/data/projects";
import { db } from "@/server/db";
import {
  announcements,
  auditLog,
  joinRequests,
  memberBadges,
  memberSkills,
  notifications,
  projectMembers,
  projectRoles,
  projects,
} from "@/server/db/schema";
import { createTestDb } from "../helpers/db";
import { NOW, createCast, createMember, viewerFor, type Cast } from "../helpers/factories";
import { actAs } from "../helpers/state";

let t: Awaited<ReturnType<typeof createTestDb>>;
let cast: Cast;

beforeAll(async () => {
  // Actions read the clock; pin it so tiers (and "notify the council") match NOW whenever this runs.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  t = await createTestDb();
  cast = await createCast();
});
afterAll(async () => {
  vi.useRealTimers();
  await t.close();
});

type Who = { id: string };

async function as(who: Who) {
  actAs(await viewerFor(who.id));
}
const view = (who: Who) => viewerFor(who.id);

function ok<T>(res: ActionResult<T>): T {
  if (!res.ok)
    throw new Error(`${res.error.code}: ${res.error.message} ${JSON.stringify(res.error.fieldErrors ?? {})}`);
  return res.data;
}
const code = (res: ActionResult<unknown>) => (res.ok ? "ok" : res.error.code);

const sent = (type: string, entityId: string) =>
  db
    .select()
    .from(notifications)
    .where(and(eq(notifications.type, type), eq(notifications.entityId, entityId)));

const audits = (action: string, entityId: string) =>
  db
    .select()
    .from(auditLog)
    .where(and(eq(auditLog.action, action), eq(auditLog.entityId, entityId)));

const badgesOf = async (memberId: string) =>
  (
    await db
      .select({ key: memberBadges.badgeKey })
      .from(memberBadges)
      .where(eq(memberBadges.memberId, memberId))
  )
    .map((b) => b.key)
    .sort();

/** An approved project inserted directly, with a lead, optional team and open roles. */
async function seedProject(opts: {
  title: string;
  lead: Who;
  members?: Who[];
  mentors?: Who[];
  roles?: { title: string; skills?: string[]; slots: number }[];
  status?: "active" | "paused" | "completed";
}) {
  const status = opts.status ?? "active";
  const slug = opts.title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const [project] = await db
    .insert(projects)
    .values({
      slug,
      title: opts.title,
      tagline: `${opts.title}, in one line`,
      kind: "independent",
      status,
      proposedBy: opts.lead.id,
      approvedAt: NOW,
      completedAt: status === "completed" ? NOW : null,
      showcaseSummary: status === "completed" ? `${opts.title} shipped.` : null,
    })
    .returning();
  if (!project) throw new Error("insert failed");
  await db.insert(projectMembers).values([
    { projectId: project.id, memberId: opts.lead.id, role: "lead" as const },
    ...(opts.members ?? []).map((m) => ({
      projectId: project.id,
      memberId: m.id,
      role: "member" as const,
    })),
    ...(opts.mentors ?? []).map((m) => ({
      projectId: project.id,
      memberId: m.id,
      role: "mentor" as const,
    })),
  ]);
  const roles = opts.roles?.length
    ? await db
        .insert(projectRoles)
        // Stamped a millisecond apart, as the actions do, so they read back in the order given.
        .values(
          opts.roles.map((r, i) => ({
            projectId: project.id,
            title: r.title,
            skills: r.skills ?? [],
            slots: r.slots,
            status: "open" as const,
            createdAt: new Date(NOW.getTime() + i),
          })),
        )
        .returning()
    : [];
  return { project, roles };
}

describe("proposals (docs/modules/03 §1, D-016, D-022)", () => {
  let proposal: { slug: string; projectId: string };

  it("a 1st year proposes and leads it; the council (and only the council) is notified", async () => {
    await as(cast.firstYear);
    proposal = ok(
      await proposeProject({
        title: "Mess menu bot",
        tagline: "Ask what's for lunch on Telegram",
        kind: "independent",
        tags: ["Python", "python", "Telegram"],
        roles: [{ title: "Backend dev", skills: ["Python"], slots: 1 }],
      }),
    );
    expect(proposal.slug).toBe("mess-menu-bot");
    const toReviewers = await sent("project.proposed", proposal.projectId);
    // project.approve: council yes; core, honorable and a bare tech-admin flag no.
    expect(toReviewers.map((n) => n.recipientId)).toEqual([cast.council.id]);
    expect(toReviewers[0]?.link).toBe("/projects/mess-menu-bot");

    const mine = await getProject(await view(cast.firstYear), proposal.slug);
    expect(mine).toMatchObject({ status: "proposed", tags: ["Python", "Telegram"] });
    expect(mine?.viewer.myRole).toBe("lead");
    expect((await listProjects(await view(cast.firstYear), { tab: "yours" })).map((p) => p.slug)).toContain(
      "mess-menu-bot",
    );
  });

  it("the council sees it in the review queue; other 1st years can't see it at all", async () => {
    const council = await view(cast.council);
    expect((await listProjects(council, { tab: "proposals" })).map((p) => p.slug)).toEqual(["mess-menu-bot"]);
    expect((await getProjectTabCounts(council)).proposals).toBe(1);
    expect((await getProject(council, proposal.slug))?.viewer.canApprove).toBe(true);

    const other = await view(cast.firstYear2);
    expect(await getProject(other, proposal.slug)).toBeNull();
    expect(await canViewProjectById(other, proposal.projectId)).toBe(false);
    expect(await listProjects(other, { tab: "proposals" })).toEqual([]);
    expect((await getProjectTabCounts(other)).proposals).toBeNull();

    // project.view_proposals lets core and honorable read it, without deciding.
    expect(await getProject(await view(cast.core), proposal.slug)).not.toBeNull();
    expect((await getProject(await view(cast.honorable), proposal.slug))?.viewer.canApprove).toBe(false);
  });

  it("only the council can approve; the proposer hears “Your project's live”", async () => {
    for (const who of [cast.core, cast.honorable, cast.firstYear]) {
      await as(who);
      expect(code(await decideProposal({ projectId: proposal.projectId, decision: "approve" }))).toBe(
        "forbidden",
      );
    }
    await as(cast.council);
    expect(ok(await decideProposal({ projectId: proposal.projectId, decision: "approve" })).status).toBe(
      "active",
    );
    const [n] = await sent("project.proposal_decided", proposal.projectId);
    expect(n).toMatchObject({
      recipientId: cast.firstYear.id,
      title: "Your project's live 🚀 Time to recruit.",
    });
    const [log] = await audits("project.approved", proposal.projectId);
    expect(log?.actorMemberId).toBe(cast.council.id);
    // A second tap (or a second council member) can't decide it again.
    expect(
      code(await decideProposal({ projectId: proposal.projectId, decision: "reject", reason: "Too late" })),
    ).toBe("conflict");

    const other = await view(cast.firstYear2);
    expect((await getProject(other, proposal.slug))?.status).toBe("active");
    expect((await listProjects(other, { tab: "active" })).map((p) => p.slug)).toContain("mess-menu-bot");
  });

  it("rejecting needs a reason, which the proposer sees", async () => {
    await as(cast.firstYear2);
    const { slug, projectId } = ok(
      await proposeProject({ title: "Campus drone delivery", tagline: "Samosas by air", kind: "research" }),
    );
    await as(cast.council);
    const noReason = await decideProposal({ projectId, decision: "reject" });
    expect(!noReason.ok && noReason.error.fieldErrors?.reason).toEqual([
      "Tell them why, so they can pitch it better next time.",
    ]);
    ok(
      await decideProposal({
        projectId,
        decision: "reject",
        reason: "Needs a flying permit. Try a ground robot first?",
      }),
    );

    expect(await getProject(await view(cast.firstYear2), slug)).toMatchObject({
      status: "rejected",
      rejectionReason: "Needs a flying permit. Try a ground robot first?",
    });
    const [n] = await sent("project.proposal_decided", projectId);
    expect(n).toMatchObject({
      recipientId: cast.firstYear2.id,
      body: "Needs a flying permit. Try a ground robot first?",
    });
    expect(await getProject(await view(cast.firstYear), slug)).toBeNull();
  });

  it("a proposer can polish their pending proposal; nobody else on their tier can", async () => {
    await as(cast.firstYear);
    const { projectId } = ok(
      await proposeProject({ title: "Notes exchange", tagline: "Swap notes", kind: "independent" }),
    );
    expect(
      code(
        await updateProject({
          projectId,
          title: "Notes exchange",
          tagline: "Swap handwritten notes before exams",
          kind: "independent",
        }),
      ),
    ).toBe("ok");
    // Only the council decides whether a project is assigned.
    expect(
      code(
        await updateProject({ projectId, title: "Notes exchange", tagline: "Swap notes", kind: "assigned" }),
      ),
    ).toBe("forbidden");
    await as(cast.firstYear2);
    expect(
      code(await updateProject({ projectId, title: "Hijacked", tagline: "Mine now", kind: "independent" })),
    ).toBe("forbidden");
  });
});

describe("joining a project (docs/modules/03 §1)", () => {
  let p: { id: string; slug: string };
  let frontend: string;
  let designer: string;
  let requestId: string;

  beforeAll(async () => {
    const made = await seedProject({
      title: "Hostel laundry tracker",
      lead: cast.firstYear,
      roles: [
        { title: "Frontend dev", skills: ["React"], slots: 2 },
        { title: "Designer", skills: ["Figma"], slots: 1 },
      ],
    });
    p = made.project;
    frontend = made.roles[0]!.id;
    designer = made.roles[1]!.id;
  });

  it("a request notifies the leads; asking twice is refused", async () => {
    await as(cast.firstYear2);
    requestId = ok(
      await requestToJoin({ projectId: p.id, roleId: frontend, message: "I've built two React apps" }),
    ).requestId;
    const [n] = await sent("project.join_request", p.id);
    expect(n).toMatchObject({ recipientId: cast.firstYear.id, link: `/projects/${p.slug}#requests` });
    expect(code(await requestToJoin({ projectId: p.id, roleId: designer }))).toBe("conflict");
  });

  it("join requests are visible to the requester, the leads and council only (03 §5.6)", async () => {
    const mine = await getProject(await view(cast.firstYear2), p.slug);
    expect(mine?.myRequest).toMatchObject({ id: requestId, roleTitle: "Frontend dev" });
    expect(mine?.joinRequests).toEqual([]);
    for (const who of [cast.core, cast.honorable, cast.attendanceManager]) {
      const seen = await getProject(await view(who), p.slug);
      expect(seen?.joinRequests).toEqual([]);
      expect(seen?.myRequest).toBeNull();
    }
    for (const who of [cast.firstYear, cast.council]) {
      const seen = await getProject(await view(who), p.slug);
      expect(seen?.joinRequests.map((r) => [r.member.name, r.roleTitle, r.message])).toEqual([
        ["Sara Khan", "Frontend dev", "I've built two React apps"],
      ]);
    }
  });

  it("a non-lead can't decide join requests", async () => {
    for (const who of [cast.firstYear2, cast.core, cast.honorable]) {
      await as(who);
      expect(code(await decideJoinRequest({ requestId, decision: "accept" }))).toBe("forbidden");
    }
  });

  it("accepting adds them with the role's title, takes a slot, and tells them", async () => {
    await as(cast.firstYear);
    expect(ok(await decideJoinRequest({ requestId, decision: "accept" })).status).toBe("accepted");
    const after = await getProject(await view(cast.firstYear), p.slug);
    expect(after?.team.map((m) => [m.name, m.role, m.roleTitle])).toEqual([
      ["Arjun Nair", "lead", null],
      ["Sara Khan", "member", "Frontend dev"],
    ]);
    expect(after?.roles.find((r) => r.id === frontend)).toMatchObject({ slots: 1, status: "open" });
    const [n] = await sent("project.join_decided", p.id);
    expect(n).toMatchObject({
      recipientId: cast.firstYear2.id,
      title: "You're in: Hostel laundry tracker 🎉",
    });
    expect(code(await decideJoinRequest({ requestId, decision: "decline" }))).toBe("conflict");
    expect((await getProject(await view(cast.firstYear2), p.slug))?.viewer.myRole).toBe("member");
  });

  it("the last slot fills the role (council can decide too); later requests for it are refused", async () => {
    await as(cast.attendanceManager);
    const { requestId: second } = ok(await requestToJoin({ projectId: p.id, roleId: frontend }));
    await as(cast.council);
    ok(await decideJoinRequest({ requestId: second, decision: "accept" }));
    const [role] = await db.select().from(projectRoles).where(eq(projectRoles.id, frontend));
    expect(role).toMatchObject({ slots: 0, status: "filled" });
    // Members stop seeing the filled role; the lead still sees it, to reopen it.
    expect((await getProject(await view(cast.core), p.slug))?.roles.map((r) => r.title)).toEqual([
      "Designer",
    ]);
    expect(
      (await getProject(await view(cast.firstYear), p.slug))?.roles.map((r) => [r.title, r.status]),
    ).toEqual([
      ["Frontend dev", "filled"],
      ["Designer", "open"],
    ]);
    await as(cast.core);
    expect(code(await requestToJoin({ projectId: p.id, roleId: frontend }))).toBe("conflict");
  });

  it("declining leaves the team as it was and lets them down gently", async () => {
    await as(cast.core);
    const { requestId: r } = ok(await requestToJoin({ projectId: p.id, roleId: designer }));
    await as(cast.firstYear);
    expect(ok(await decideJoinRequest({ requestId: r, decision: "decline" })).status).toBe("declined");
    const [req] = await db.select().from(joinRequests).where(eq(joinRequests.id, r));
    expect(req?.status).toBe("declined");
    const toCore = (await sent("project.join_decided", p.id)).filter((n) => n.recipientId === cast.core.id);
    expect(toCore.map((n) => n.title)).toEqual([
      "Your request to join “Hostel laundry tracker” wasn't accepted",
    ]);
    expect((await getProject(await view(cast.firstYear), p.slug))?.team).toHaveLength(3);
  });
});

describe("team space", () => {
  it("leads manage open roles; members can't", async () => {
    const { project } = await seedProject({
      title: "Timetable scraper",
      lead: cast.firstYear,
      members: [cast.firstYear2],
    });
    await as(cast.firstYear2);
    expect(code(await saveOpenRole({ projectId: project.id, title: "Tester", slots: 1 }))).toBe("forbidden");
    await as(cast.firstYear);
    const { roleId } = ok(
      await saveOpenRole({ projectId: project.id, title: "Tester", skills: ["QA"], slots: 2 }),
    );
    expect(
      (await getProject(await view(cast.core), project.slug))?.roles.map((r) => [r.title, r.slots]),
    ).toEqual([["Tester", 2]]);
    ok(await setOpenRoleStatus({ projectId: project.id, roleId, status: "closed" }));
    expect((await getProject(await view(cast.core), project.slug))?.roles).toEqual([]);
  });

  it("only the team posts updates and milestones", async () => {
    const { project } = await seedProject({
      title: "Placement tracker",
      lead: cast.firstYear,
      members: [cast.firstYear2],
    });
    await as(cast.core);
    expect(code(await postProjectUpdate({ projectId: project.id, bodyMd: "Drive-by update" }))).toBe(
      "forbidden",
    );
    await as(cast.firstYear2);
    ok(await postProjectUpdate({ projectId: project.id, bodyMd: "Scraper works for 3 companies." }));
    ok(await addMilestone({ projectId: project.id, title: "Beta for 2nd years", dueDate: "2027-01-15" }));
    const seen = await getProject(await view(cast.core), project.slug);
    expect(seen?.updates.map((u) => [u.bodyMd, u.author?.name, u.canDelete])).toEqual([
      ["Scraper works for 3 companies.", "Sara Khan", false],
    ]);
    expect(seen?.milestones.map((m) => [m.title, m.dueDate, m.doneAt])).toEqual([
      ["Beta for 2nd years", "2027-01-15", null],
    ]);
    expect(seen?.stale).toBe(false);
  });
});

describe("Team Player badge", () => {
  it("is awarded after three accepted join requests", async () => {
    const joiner = await createMember({ name: "Tanya Rao" });
    const leads = [cast.core, cast.council, cast.honorable];
    for (const [i, lead] of leads.entries()) {
      const { project, roles } = await seedProject({
        title: `Club project ${i + 1}`,
        lead,
        roles: [{ title: "Helper", slots: 1 }],
      });
      await as(joiner);
      const { requestId } = ok(await requestToJoin({ projectId: project.id, roleId: roles[0]!.id }));
      await as(lead);
      ok(await decideJoinRequest({ requestId, decision: "accept" }));
      expect((await badgesOf(joiner.id)).includes("team_player")).toBe(i === leads.length - 1);
    }
  });
});

describe("mentors (D-029)", () => {
  it("honorable members join as mentors without taking a slot; 1st years can't", async () => {
    const { project } = await seedProject({
      title: "Exam timetable app",
      lead: cast.firstYear,
      roles: [{ title: "Backend dev", slots: 1 }],
    });
    await as(cast.firstYear2);
    expect(code(await joinAsMentor({ projectId: project.id }))).toBe("forbidden");
    await as(cast.honorable);
    ok(await joinAsMentor({ projectId: project.id }));
    const seen = await getProject(await view(cast.firstYear), project.slug);
    expect(seen?.team.find((m) => m.id === cast.honorable.id)).toMatchObject({
      role: "mentor",
      honorable: true,
    });
    expect(seen?.roles.map((r) => r.slots)).toEqual([1]);
    expect((await sent("project.join_request", project.id)).map((n) => n.recipientId)).toEqual([
      cast.firstYear.id,
    ]);
    expect(code(await joinAsMentor({ projectId: project.id }))).toBe("conflict");
  });
});

describe("leaving and handing over (docs/modules/03 §1)", () => {
  it("a lead must hand over before leaving; the new lead hears about it", async () => {
    const { project } = await seedProject({
      title: "Society website",
      lead: cast.firstYear,
      members: [cast.firstYear2],
    });
    expect((await getProject(await view(cast.firstYear), project.slug))?.viewer.mustHandOverToLeave).toBe(
      true,
    );
    await as(cast.firstYear);
    const blocked = await leaveProject({ projectId: project.id });
    expect(!blocked.ok && blocked.error).toMatchObject({
      code: "conflict",
      message: "Hand over lead to someone before you leave.",
    });

    await as(cast.firstYear2);
    expect(code(await handOverLead({ projectId: project.id, memberId: cast.firstYear2.id }))).toBe(
      "forbidden",
    );
    await as(cast.firstYear);
    ok(await handOverLead({ projectId: project.id, memberId: cast.firstYear2.id }));
    const [n] = await sent("project.join_decided", project.id);
    expect(n).toMatchObject({
      recipientId: cast.firstYear2.id,
      title: "You're now a lead on “Society website”",
    });
    ok(await leaveProject({ projectId: project.id }));
    expect(
      (await getProject(await view(cast.firstYear2), project.slug))?.team.map((m) => [m.name, m.role]),
    ).toEqual([["Sara Khan", "lead"]]);

    await as(cast.firstYear2);
    const alone = await leaveProject({ projectId: project.id });
    expect(!alone.ok && alone.error.message).toBe("You're the only one here. Archive the project instead.");
  });
});

describe("shipping a project (docs/modules/03 §1, D-028)", () => {
  it("awards Shipped It to the team and Mentor to mentors, closes roles, and lands in the showcase", async () => {
    const { project, roles } = await seedProject({
      title: "Smart attendance",
      lead: cast.firstYear,
      members: [cast.firstYear2],
      mentors: [cast.honorable],
      roles: [{ title: "ML engineer", slots: 1 }],
    });
    await as(cast.core);
    const { requestId } = ok(await requestToJoin({ projectId: project.id, roleId: roles[0]!.id }));

    await as(cast.firstYear2);
    expect(code(await completeProject({ projectId: project.id, summary: "Done" }))).toBe("forbidden");
    await as(cast.firstYear);
    const res = ok(
      await completeProject({
        projectId: project.id,
        summary: "Marks attendance from the Meet report in one tap.",
        outcome: "Used at four GBMs.",
        links: [{ kind: "repo", url: "https://github.com/example/smart-attendance" }],
        shareWin: true,
      }),
    );
    expect(res.awarded).toBe(3);
    expect(await badgesOf(cast.firstYear.id)).toContain("shipped_it");
    expect(await badgesOf(cast.firstYear2.id)).toContain("shipped_it");
    const mentor = await badgesOf(cast.honorable.id);
    expect(mentor).toContain("mentor");
    expect(mentor).not.toContain("shipped_it");

    // "Share in Wins" posts a win announcement linking back to the project.
    const [win] = await db
      .select()
      .from(announcements)
      .where(eq(announcements.ctaUrl, `/projects/${project.slug}`));
    expect(win).toMatchObject({
      kind: "win",
      title: "Shipped: Smart attendance 🚀",
      bodyMd: "Marks attendance from the Meet report in one tap.",
    });

    // Open roles close; a request still waiting is declined, and the requester is told.
    expect((await db.select().from(projectRoles).where(eq(projectRoles.id, roles[0]!.id)))[0]?.status).toBe(
      "closed",
    );
    expect((await db.select().from(joinRequests).where(eq(joinRequests.id, requestId)))[0]?.status).toBe(
      "declined",
    );
    expect((await sent("project.join_decided", project.id)).map((n) => n.recipientId)).toEqual([
      cast.core.id,
    ]);
    expect(await audits("project.completed", project.id)).toHaveLength(1);

    const anyone = await view(cast.attendanceManager);
    expect((await listProjects(anyone, { tab: "showcase" })).map((p) => p.slug)).toContain(project.slug);
    expect((await listProjects(anyone, { tab: "active" })).map((p) => p.slug)).not.toContain(project.slug);
    expect((await getRecentShippedProjects(anyone, 5))[0]).toEqual({
      slug: project.slug,
      title: "Smart attendance",
      tagline: "Smart attendance, in one line",
      completedAt: NOW,
    });
    const detail = await getProject(anyone, project.slug);
    expect(detail).toMatchObject({
      status: "completed",
      showcaseSummary: "Marks attendance from the Meet report in one tap.",
      outcome: "Used at four GBMs.",
    });
    expect(detail?.links.map((l) => [l.kind, l.url])).toEqual([
      ["repo", "https://github.com/example/smart-attendance"],
    ]);

    expect(code(await completeProject({ projectId: project.id, summary: "Again" }))).toBe("conflict");
  });

  it("awards Builder ×3 at a member's third shipped project; no win post unless asked", async () => {
    const kunal = await createMember({ name: "Kunal Mehta" });
    await seedProject({ title: "Old project one", lead: cast.core, members: [kunal], status: "completed" });
    await seedProject({ title: "Old project two", lead: cast.core, members: [kunal], status: "completed" });
    const { project } = await seedProject({ title: "Third time lucky", lead: cast.core, members: [kunal] });
    await as(cast.core);
    ok(await completeProject({ projectId: project.id, summary: "It shipped." }));
    expect(await badgesOf(kunal.id)).toEqual(["builder", "shipped_it"]);
    expect(
      await db
        .select()
        .from(announcements)
        .where(eq(announcements.ctaUrl, `/projects/${project.slug}`)),
    ).toEqual([]);
  });
});

describe("showcase privacy (docs/03 §5)", () => {
  it("project and showcase data never include email, roll number or phone", async () => {
    const builder = await createMember({
      name: "Lavanya Pillai",
      rollNo: "2K24/AI/117",
      phone: "+919876543210",
      phoneVisible: true,
    });
    const { project } = await seedProject({ title: "Lab inventory", lead: builder, status: "completed" });
    for (const who of [cast.firstYear2, cast.council]) {
      const v = await view(who);
      const json = JSON.stringify([
        await listProjects(v, { tab: "showcase" }),
        await getProject(v, project.slug),
        await getRecentShippedProjects(v, 20),
      ]);
      expect(json).toContain("Lavanya Pillai");
      for (const secret of [builder.email, "2K24/AI/117", "9876543210"]) expect(json).not.toContain(secret);
    }
  });
});

describe("public showcase toggle (Open C16)", () => {
  it("is council only, needs a shipped project, and is audited", async () => {
    const { project: shipped } = await seedProject({
      title: "Robot arm",
      lead: cast.firstYear,
      status: "completed",
    });
    const { project: live } = await seedProject({ title: "Drone swarm", lead: cast.firstYear });
    await as(cast.firstYear);
    expect(code(await setProjectPublic({ projectId: shipped.id, isPublic: true }))).toBe("forbidden");
    await as(cast.council);
    expect(code(await setProjectPublic({ projectId: live.id, isPublic: true }))).toBe("conflict");
    ok(await setProjectPublic({ projectId: shipped.id, isPublic: true }));
    const [log] = await audits("project.public", shipped.id);
    expect(log).toMatchObject({
      actorMemberId: cast.council.id,
      before: { isPublic: false },
      after: { isPublic: true },
    });
  });
});

describe("assigned projects", () => {
  it("only the council creates them, directly active, and the team is told", async () => {
    const input = {
      title: "AIMS website revamp",
      tagline: "A site we're proud of",
      team: [
        { memberId: cast.core.id, role: "lead" as const },
        { memberId: cast.firstYear2.id, role: "member" as const, roleTitle: "Frontend" },
      ],
    };
    await as(cast.firstYear);
    expect(code(await createAssignedProject(input))).toBe("forbidden");
    await as(cast.council);
    const noLead = await createAssignedProject({
      ...input,
      team: [{ memberId: cast.core.id, role: "member" }],
    });
    expect(!noLead.ok && noLead.error.fieldErrors?.team).toEqual(["Pick at least one lead."]);

    const { slug, projectId } = ok(await createAssignedProject(input));
    const p = await getProject(await view(cast.firstYear), slug);
    expect(p).toMatchObject({ status: "active", kind: "assigned" });
    expect(p?.team.map((m) => [m.name, m.role, m.roleTitle])).toEqual([
      ["Dev Khanna", "lead", null],
      ["Sara Khan", "member", "Frontend"],
    ]);
    expect((await sent("project.join_decided", projectId)).map((n) => n.recipientId).sort()).toEqual(
      [cast.core.id, cast.firstYear2.id].sort(),
    );
    expect(await audits("project.create_assigned", projectId)).toHaveLength(1);
  });
});

describe("CSV import (D-033)", () => {
  const csv = (rows: string[]) =>
    ["title,kind,status,lead_emails,member_emails,links,tagline,tags", ...rows].join("\n");

  it("is for the tech admin only", async () => {
    await as(cast.council);
    expect(
      code(await importProjects({ csv: csv([`Thing,independent,active,${cast.core.email},,,,`]) })),
    ).toBe("forbidden");
  });

  it("checks every row, imports only the valid ones, audits, and never duplicates on a re-run", async () => {
    const file = csv([
      `"Placement prep bot",independent,active,${cast.core.email},"${cast.firstYear.email}:Frontend; ${cast.honorable.email}:mentor","repo=https://github.com/example/prep-bot",Mock interviews on demand,"LLMs; Careers"`,
      `"Ghost project",independent,active,nobody@example.com,,,,`,
      `,independent,active,${cast.core.email},,,,`,
    ]);
    await as(cast.techAdmin);
    const dry = ok(await importProjects({ csv: file }));
    expect(dry.created).toBe(0);
    expect(dry.rows.map((r) => [r.line, r.errors])).toEqual([
      [2, []],
      [3, ["nobody@example.com isn't on the member list."]],
      [4, ["Missing title."]],
    ]);
    expect(await db.select().from(projects).where(eq(projects.title, "Placement prep bot"))).toEqual([]);

    expect(ok(await importProjects({ csv: file, dryRun: false })).created).toBe(1);
    const imported = await getProject(await view(cast.firstYear2), "placement-prep-bot");
    expect(imported).toMatchObject({
      status: "active",
      tagline: "Mock interviews on demand",
      tags: ["Careers", "LLMs"],
    });
    expect(imported?.team.map((m) => [m.name, m.role, m.roleTitle])).toEqual([
      ["Dev Khanna", "lead", null],
      ["Arjun Nair", "member", "Frontend"],
      ["Riya Malhotra", "mentor", null],
    ]);
    expect(imported?.links.map((l) => [l.kind, l.url])).toEqual([
      ["repo", "https://github.com/example/prep-bot"],
    ]);
    const [log] = await db.select().from(auditLog).where(eq(auditLog.action, "project.import"));
    expect(log?.after).toEqual({ count: 1, titles: ["Placement prep bot"] });

    const again = ok(await importProjects({ csv: file, dryRun: false }));
    expect(again.created).toBe(0);
    expect(again.rows[0]?.errors).toEqual(["A project called “Placement prep bot” already exists."]);
  });
});

describe("Home helpers (docs/08 §6)", () => {
  it("requests to decide go to leads, open roles match your skills, and the queue count to approvers", async () => {
    const seeker = await createMember({ name: "Mira Das" });
    await db.insert(memberSkills).values({ memberId: seeker.id, label: "Figma" });
    const lead = await createMember({ name: "Omar Sheikh" });
    const { project, roles } = await seedProject({
      title: "Canteen queue cam",
      lead,
      roles: [
        { title: "UI designer", skills: ["figma", "Illustration"], slots: 1 },
        { title: "CV engineer", skills: ["OpenCV"], slots: 1 },
      ],
    });

    const before = await getProjectHomeItems(await view(seeker));
    expect(before.openRolesForYou).toContainEqual({
      projectSlug: project.slug,
      projectTitle: "Canteen queue cam",
      roleTitle: "UI designer",
      skills: ["figma", "Illustration"],
    });
    expect(before.openRolesForYou.map((r) => r.roleTitle)).not.toContain("CV engineer");
    expect(before.pendingProposals).toBeNull();

    await as(seeker);
    ok(await requestToJoin({ projectId: project.id, roleId: roles[0]!.id }));
    // Already asked: no longer suggested.
    expect(
      (await getProjectHomeItems(await view(seeker))).openRolesForYou.map((r) => r.projectSlug),
    ).not.toContain(project.slug);
    expect((await getProjectHomeItems(await view(lead))).joinRequestsToDecide).toEqual([
      expect.objectContaining({
        projectSlug: project.slug,
        projectTitle: "Canteen queue cam",
        memberName: "Mira Das",
      }),
    ]);

    // Council's Home shows the proposal queue count, not every team's requests.
    const forCouncil = await getProjectHomeItems(await view(cast.council));
    expect(forCouncil.joinRequestsToDecide.map((r) => r.projectSlug)).not.toContain(project.slug);
    const [pending] = await db.select({ n: count() }).from(projects).where(eq(projects.status, "proposed"));
    expect(forCouncil.pendingProposals).toBe(pending?.n);
  });
});
