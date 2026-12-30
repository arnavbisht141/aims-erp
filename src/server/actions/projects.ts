"use server";
import { and, count, eq, inArray, isNull, like, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { parseProjectImport, type ImportPreviewRow } from "@/features/projects/import-parse";
import {
  canTransition,
  MAX_LEADS,
  nextFreeSlug,
  projectSlugBase,
  teamView,
  type TeamRole,
} from "@/features/projects/logic";
import {
  completeProjectSchema,
  createAssignedProjectSchema,
  decideProposalSchema,
  importProjectsSchema,
  milestoneSchema,
  projectUpdateSchema,
  proposeProjectSchema,
  requestToJoinSchema,
  saveOpenRoleSchema,
  updateProjectSchema,
} from "@/features/projects/schemas";
import { assertCan, buildViewer, can, type Viewer } from "@/server/authz/access";
import type { Permission } from "@/server/authz/permissions";
import { canDecideJoinRequest, canManageProject, canPostProjectUpdate } from "@/server/authz/policies";
import { loadSettings } from "@/server/data/settings";
import type { Tx } from "@/server/db";
import {
  announcements,
  collabPosts,
  joinRequests,
  memberEmails,
  memberRoles,
  members,
  projectLinks,
  projectMembers,
  projectMilestones,
  projectRoles,
  projects,
  projectTags,
  projectUpdates,
  roleDefinitions,
} from "@/server/db/schema";
import {
  ConflictError,
  ForbiddenError,
  isUniqueViolation,
  NotFoundError,
  ValidationError,
} from "@/server/errors";
import { audit } from "@/server/services/audit";
import { awardBadge } from "@/server/services/badges";
import { notify } from "@/server/services/notify";
import { action } from "./_action";

/**
 * Project mutations (docs/modules/03). Every one: Zod → viewer → permission/policy → transaction →
 * audit (sensitive ones) → notify. Decisions use conditional updates (`where status = 'pending'`)
 * so two people tapping at once can't both win.
 */

/* ---------- helpers ---------- */

type TeamRow = { rowId: string; id: string; role: TeamRole };

async function loadProject(tx: Tx, projectId: string) {
  const [p] = await tx.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!p) throw new NotFoundError("That project doesn't exist any more.");
  const team: TeamRow[] = await tx
    .select({ rowId: projectMembers.id, id: projectMembers.memberId, role: projectMembers.role })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), isNull(projectMembers.leftAt)));
  return { p, team, tv: teamView(team) };
}

async function uniqueSlug(
  tx: Tx,
  title: string,
  alsoTaken: ReadonlySet<string> = new Set(),
): Promise<string> {
  const base = projectSlugBase(title);
  // slugify() only emits [a-z0-9-], so the LIKE pattern has no wildcards to escape.
  const rows = await tx
    .select({ slug: projects.slug })
    .from(projects)
    .where(or(eq(projects.slug, base), like(projects.slug, `${base}-%`)));
  return nextFreeSlug(base, new Set([...rows.map((r) => r.slug), ...alsoTaken]));
}

async function replaceTags(tx: Tx, projectId: string, tags: string[]) {
  await tx.delete(projectTags).where(eq(projectTags.projectId, projectId));
  if (tags.length) await tx.insert(projectTags).values(tags.map((label) => ({ projectId, label })));
}

/**
 * Rows inserted in one statement share a timestamp, and ids are random, so reads would shuffle them.
 * Stamping each a millisecond apart keeps the order the person typed (reads sort by createdAt).
 */
const inOrder = (now: Date, i: number) => new Date(now.getTime() + i);

async function replaceLinks(
  tx: Tx,
  projectId: string,
  links: { kind: string; url: string; label: string | null }[],
  now: Date,
) {
  await tx.delete(projectLinks).where(eq(projectLinks.projectId, projectId));
  if (links.length) {
    await tx.insert(projectLinks).values(
      links.map((l, i) => ({
        projectId,
        kind: l.kind,
        url: l.url,
        label: l.label,
        createdAt: inOrder(now, i),
      })),
    );
  }
}

async function insertRoles(
  tx: Tx,
  projectId: string,
  roles: { title: string; skills: string[]; slots: number }[],
  now: Date,
) {
  if (roles.length) {
    await tx.insert(projectRoles).values(
      roles.map((r, i) => ({
        projectId,
        title: r.title,
        skills: r.skills,
        slots: r.slots,
        status: "open" as const,
        createdAt: inOrder(now, i),
      })),
    );
  }
}

/**
 * Members whose tier or specific roles grant a permission, ignoring the tech-admin flag: "notify
 * the council" should reach council and anyone given the power by a role, not every tech admin.
 * Pure permission logic via buildViewer, so no tier checks leak into features.
 */
async function memberIdsWithPermission(tx: Tx, permission: Permission, now: Date): Promise<string[]> {
  const { rollover } = await loadSettings(tx);
  const roster = await tx
    .select({
      id: members.id,
      name: members.name,
      avatarUrl: members.avatarUrl,
      gradYear: members.gradYear,
      status: members.status,
      isTechAdmin: members.isTechAdmin,
      tierOverride: members.tierOverride,
      tierOverrideUntil: members.tierOverrideUntil,
      onboardedAt: members.onboardedAt,
    })
    .from(members)
    .where(ne(members.status, "inactive"));
  const grants = await tx
    .select({
      memberId: memberRoles.memberId,
      roleKey: memberRoles.roleKey,
      expiresAt: memberRoles.expiresAt,
      revokedAt: memberRoles.revokedAt,
      permissions: roleDefinitions.permissions,
    })
    .from(memberRoles)
    .innerJoin(roleDefinitions, eq(roleDefinitions.key, memberRoles.roleKey))
    .where(isNull(memberRoles.revokedAt));
  const byMember = new Map<string, typeof grants>();
  for (const g of grants) byMember.set(g.memberId, [...(byMember.get(g.memberId) ?? []), g]);
  return roster
    .filter((m) =>
      buildViewer("", { ...m, isTechAdmin: false }, byMember.get(m.id) ?? [], now, rollover)?.permissions.has(
        permission,
      ),
    )
    .map((m) => m.id);
}

const projectLink = (slug: string, hash = "") => `/projects/${slug}${hash}`;

/* ---------- proposals ---------- */

/** Anyone can propose [D-022]. The proposer becomes the lead; the council gets a notification. */
export const proposeProject = action(
  proposeProjectSchema,
  async (input, { viewer, tx, now, afterCommit }) => {
    assertCan(viewer, "project.propose", "Proposing projects isn't open to you yet.");
    const slug = await uniqueSlug(tx, input.title);
    const [p] = await tx
      .insert(projects)
      .values({
        slug,
        title: input.title,
        tagline: input.tagline,
        descriptionMd: input.descriptionMd,
        kind: input.kind,
        status: "proposed",
        proposedBy: viewer.memberId,
      })
      .returning({ id: projects.id });
    if (!p) throw new Error("insert failed");
    await tx.insert(projectMembers).values({ projectId: p.id, memberId: viewer.memberId, role: "lead" });
    await replaceTags(tx, p.id, input.tags);
    await replaceLinks(tx, p.id, input.links, now);
    await insertRoles(tx, p.id, input.roles, now);

    // "Turn into a proposal" from your own collab post links the two.
    if (input.fromCollabId) {
      await tx
        .update(collabPosts)
        .set({ projectId: p.id })
        .where(
          and(
            eq(collabPosts.id, input.fromCollabId),
            can(viewer, "project.manage_any") ? undefined : eq(collabPosts.authorId, viewer.memberId),
          ),
        );
    }

    const reviewers = await memberIdsWithPermission(tx, "project.approve", now);
    await notify(
      tx,
      {
        recipients: reviewers,
        type: "project.proposed",
        title: `${viewer.name} proposed “${input.title}”`,
        body: input.tagline,
        link: projectLink(slug),
        actorId: viewer.memberId,
        entity: { type: "project", id: p.id },
      },
      afterCommit,
    );
    return { slug, projectId: p.id };
  },
);

/** Council approves or rejects with a reason [D-016]; the proposer hears either way. */
export const decideProposal = action(
  decideProposalSchema,
  async (input, { viewer, tx, now, afterCommit }) => {
    assertCan(viewer, "project.approve", "Only the council can approve projects.");
    const { p } = await loadProject(tx, input.projectId);
    if (p.status !== "proposed") throw new ConflictError("Someone already decided this one.");
    const approve = input.decision === "approve";
    const [updated] = await tx
      .update(projects)
      .set(
        approve
          ? {
              status: "active",
              approvedBy: viewer.memberId,
              approvedAt: now,
              startedAt: now,
              rejectionReason: null,
            }
          : { status: "rejected", rejectionReason: input.reason },
      )
      .where(and(eq(projects.id, p.id), eq(projects.status, "proposed")))
      .returning({ status: projects.status });
    if (!updated) throw new ConflictError("Someone already decided this one.");
    await audit(tx, viewer.memberId, approve ? "project.approved" : "project.rejected", "project", p.id, {
      before: { status: "proposed" },
      after: { status: updated.status, reason: approve ? null : input.reason },
    });
    if (p.proposedBy) {
      await notify(
        tx,
        {
          recipients: [p.proposedBy],
          type: "project.proposal_decided",
          title: approve
            ? "Your project's live 🚀 Time to recruit."
            : `“${p.title}” wasn't approved this time`,
          body: approve ? p.title : input.reason,
          link: projectLink(p.slug),
          actorId: viewer.memberId,
          entity: { type: "project", id: p.id },
        },
        afterCommit,
      );
    }
    return { slug: p.slug, status: updated.status };
  },
);

/** Assigned projects: the council creates them directly as active, with a team [Proposed]. */
export const createAssignedProject = action(
  createAssignedProjectSchema,
  async (input, { viewer, tx, now, afterCommit }) => {
    assertCan(viewer, "project.create_assigned", "Only the council can create assigned projects.");
    const ids = input.team.map((t) => t.memberId);
    const found = await tx
      .select({ id: members.id })
      .from(members)
      .where(and(inArray(members.id, ids), ne(members.status, "inactive")));
    if (found.length !== ids.length)
      throw new ValidationError("Someone on the team isn't an active member.", {
        team: ["Someone on the team isn't an active member."],
      });

    const slug = await uniqueSlug(tx, input.title);
    const [p] = await tx
      .insert(projects)
      .values({
        slug,
        title: input.title,
        tagline: input.tagline,
        descriptionMd: input.descriptionMd,
        kind: input.kind,
        status: "active",
        approvedBy: viewer.memberId,
        approvedAt: now,
        startedAt: now,
      })
      .returning({ id: projects.id });
    if (!p) throw new Error("insert failed");
    await tx.insert(projectMembers).values(
      input.team.map((t) => ({
        projectId: p.id,
        memberId: t.memberId,
        role: t.role,
        roleTitle: t.roleTitle,
      })),
    );
    await replaceTags(tx, p.id, input.tags);
    await replaceLinks(tx, p.id, input.links, now);
    await insertRoles(tx, p.id, input.roles, now);
    await audit(tx, viewer.memberId, "project.create_assigned", "project", p.id, {
      after: { title: input.title, team: input.team },
    });
    for (const t of input.team) {
      await notify(
        tx,
        {
          recipients: [t.memberId],
          type: "project.join_decided",
          title: `You're on “${input.title}”`,
          body:
            t.role === "lead"
              ? "You're leading this one."
              : t.roleTitle
                ? `As ${t.roleTitle}.`
                : "Say hi to the team.",
          link: projectLink(slug),
          actorId: viewer.memberId,
          entity: { type: "project", id: p.id },
        },
        afterCommit,
      );
    }
    return { slug, projectId: p.id };
  },
);

/** Leads (or project.manage_any) edit details; a proposer can polish a pending proposal. Slugs never change. */
export const updateProject = action(updateProjectSchema, async (input, { viewer, tx, now }) => {
  const { p, tv } = await loadProject(tx, input.projectId);
  const proposerEditing = p.status === "proposed" && p.proposedBy === viewer.memberId;
  if (!proposerEditing && !canManageProject(viewer, tv))
    throw new ForbiddenError("Only the project's leads can edit it.");
  if (p.status === "rejected")
    throw new ConflictError("This proposal was closed. Propose it again with the changes.");
  const touchesAssigned = input.kind !== p.kind && (input.kind === "assigned" || p.kind === "assigned");
  if (touchesAssigned && !can(viewer, "project.create_assigned"))
    throw new ForbiddenError("Only the council can change whether a project is assigned.");
  await tx
    .update(projects)
    .set({ title: input.title, tagline: input.tagline, descriptionMd: input.descriptionMd, kind: input.kind })
    .where(eq(projects.id, p.id));
  await replaceTags(tx, p.id, input.tags);
  await replaceLinks(tx, p.id, input.links, now);
  return { slug: p.slug };
});

export const setProjectStatus = action(
  z.object({ projectId: z.uuid(), status: z.enum(["active", "paused", "archived"]) }),
  async (input, { viewer, tx }) => {
    const { p, tv } = await loadProject(tx, input.projectId);
    if (!canManageProject(viewer, tv)) throw new ForbiddenError("Only the project's leads can do that.");
    if (!canTransition(p.status, input.status))
      throw new ConflictError(`A ${p.status} project can't be moved to ${input.status}.`);
    await tx.update(projects).set({ status: input.status }).where(eq(projects.id, p.id));
    if (input.status === "archived" || p.status === "archived") {
      await audit(tx, viewer.memberId, "project.status", "project", p.id, {
        before: { status: p.status },
        after: { status: input.status },
      });
    }
    return { status: input.status };
  },
);

/* ---------- completion and showcase ---------- */

/**
 * Leads mark the project shipped with showcase fields. Awards Shipped It to every lead and member,
 * Builder ×3 at three completed projects, and Mentor to mentors [D-028]. "Share in Wins" is opt-in
 * consent for the auto-generated win announcement (docs/modules/09 §1).
 */
export const completeProject = action(
  completeProjectSchema,
  async (input, { viewer, tx, now, afterCommit }) => {
    const { p, team, tv } = await loadProject(tx, input.projectId);
    if (!canManageProject(viewer, tv))
      throw new ForbiddenError("Only the project's leads can mark it shipped.");
    if (p.status !== "active" && p.status !== "paused")
      throw new ConflictError("Only active or paused projects can be marked shipped.");
    const [done] = await tx
      .update(projects)
      .set({
        status: "completed",
        completedAt: now,
        showcaseSummary: input.summary,
        outcome: input.outcome,
        coverUrl: input.coverUrl ?? p.coverUrl,
      })
      .where(and(eq(projects.id, p.id), inArray(projects.status, ["active", "paused"])))
      .returning({ id: projects.id });
    if (!done) throw new ConflictError("Someone already updated this project. Refresh and try again.");
    await replaceLinks(tx, p.id, input.links, now);
    await tx
      .update(projectRoles)
      .set({ status: "closed" })
      .where(and(eq(projectRoles.projectId, p.id), eq(projectRoles.status, "open")));

    // Requests still waiting can't be met any more: close them and let people know.
    const waiting = await tx
      .update(joinRequests)
      .set({ status: "declined", decidedBy: viewer.memberId, decidedAt: now })
      .where(and(eq(joinRequests.projectId, p.id), eq(joinRequests.status, "pending")))
      .returning({ memberId: joinRequests.memberId });
    await notify(
      tx,
      {
        recipients: waiting.map((w) => w.memberId),
        type: "project.join_decided",
        title: `“${p.title}” shipped before your request was decided`,
        body: "The open roles are closed now. There are more on the board.",
        link: "/projects?tab=roles",
        actorId: viewer.memberId,
        entity: { type: "project", id: p.id },
      },
      afterCommit,
    );

    let awarded = 0;
    for (const m of team) {
      if (m.role === "mentor") {
        if (
          await awardBadge(
            tx,
            { memberId: m.id, badgeKey: "mentor", message: `Mentored “${p.title}” to the finish.` },
            afterCommit,
          )
        )
          awarded++;
        continue;
      }
      if (
        await awardBadge(
          tx,
          { memberId: m.id, badgeKey: "shipped_it", message: `Shipped “${p.title}”.` },
          afterCommit,
        )
      )
        awarded++;
      const [shipped] = await tx
        .select({ n: sql<number>`count(distinct ${projectMembers.projectId})::int` })
        .from(projectMembers)
        .innerJoin(projects, eq(projects.id, projectMembers.projectId))
        .where(
          and(
            eq(projectMembers.memberId, m.id),
            isNull(projectMembers.leftAt),
            inArray(projectMembers.role, ["lead", "member"]),
            eq(projects.status, "completed"),
          ),
        );
      if (
        (shipped?.n ?? 0) >= 3 &&
        (await awardBadge(tx, { memberId: m.id, badgeKey: "builder" }, afterCommit))
      )
        awarded++;
    }

    if (input.shareWin) {
      await tx.insert(announcements).values({
        title: `Shipped: ${p.title} 🚀`,
        bodyMd: input.summary,
        kind: "win",
        audience: { kind: "all" },
        ctaLabel: "See the project",
        ctaUrl: projectLink(p.slug),
        coverUrl: input.coverUrl ?? p.coverUrl,
        authorId: viewer.memberId,
      });
    }
    await audit(tx, viewer.memberId, "project.completed", "project", p.id, {
      before: { status: p.status },
      after: { status: "completed", shareWin: input.shareWin },
    });
    return { slug: p.slug, awarded };
  },
);

/** Public showcase pages are Open C16: the toggle exists (council only), the public page does not yet. */
export const setProjectPublic = action(
  z.object({ projectId: z.uuid(), isPublic: z.boolean() }),
  async (input, { viewer, tx }) => {
    assertCan(viewer, "showcase.publish_public", "Only the council can make a showcase page public.");
    const { p } = await loadProject(tx, input.projectId);
    if (p.status !== "completed") throw new ConflictError("Only shipped projects can be public.");
    await tx.update(projects).set({ isPublic: input.isPublic }).where(eq(projects.id, p.id));
    await audit(tx, viewer.memberId, "project.public", "project", p.id, {
      before: { isPublic: p.isPublic },
      after: { isPublic: input.isPublic },
    });
    return { isPublic: input.isPublic };
  },
);

/* ---------- open roles ---------- */

function assertCanEditRoles(
  viewer: Viewer,
  p: { status: string; proposedBy: string | null },
  tv: { leadIds: string[]; teamIds: string[] },
) {
  const proposerEditing = p.status === "proposed" && p.proposedBy === viewer.memberId;
  if (!proposerEditing && !canManageProject(viewer, tv))
    throw new ForbiddenError("Only the project's leads can change roles.");
  if (!["proposed", "active", "paused"].includes(p.status))
    throw new ConflictError("Roles are closed on this project.");
}

export const saveOpenRole = action(saveOpenRoleSchema, async (input, { viewer, tx }) => {
  const { p, tv } = await loadProject(tx, input.projectId);
  assertCanEditRoles(viewer, p, tv);
  if (input.roleId) {
    const [role] = await tx
      .update(projectRoles)
      .set({ title: input.title, skills: input.skills, slots: input.slots, status: "open" })
      .where(and(eq(projectRoles.id, input.roleId), eq(projectRoles.projectId, p.id)))
      .returning({ id: projectRoles.id });
    if (!role) throw new NotFoundError("That role doesn't exist any more.");
    return { roleId: role.id };
  }
  const [role] = await tx
    .insert(projectRoles)
    .values({ projectId: p.id, title: input.title, skills: input.skills, slots: input.slots, status: "open" })
    .returning({ id: projectRoles.id });
  return { roleId: role!.id };
});

export const setOpenRoleStatus = action(
  z.object({ projectId: z.uuid(), roleId: z.uuid(), status: z.enum(["open", "closed"]) }),
  async (input, { viewer, tx }) => {
    const { p, tv } = await loadProject(tx, input.projectId);
    assertCanEditRoles(viewer, p, tv);
    const [role] = await tx
      .update(projectRoles)
      .set(
        input.status === "open"
          ? { status: "open", slots: sql`greatest(${projectRoles.slots}, 1)` }
          : { status: "closed" },
      )
      .where(and(eq(projectRoles.id, input.roleId), eq(projectRoles.projectId, p.id)))
      .returning({ id: projectRoles.id });
    if (!role) throw new NotFoundError("That role doesn't exist any more.");
    return { status: input.status };
  },
);

export const deleteOpenRole = action(
  z.object({ projectId: z.uuid(), roleId: z.uuid() }),
  async (input, { viewer, tx }) => {
    const { p, tv } = await loadProject(tx, input.projectId);
    assertCanEditRoles(viewer, p, tv);
    const pending = await tx
      .select({ n: count() })
      .from(joinRequests)
      .where(and(eq(joinRequests.projectRoleId, input.roleId), eq(joinRequests.status, "pending")));
    if ((pending[0]?.n ?? 0) > 0)
      throw new ConflictError(
        "Someone's asked to join as this. Decide their request first, or close the role.",
      );
    await tx
      .delete(projectRoles)
      .where(and(eq(projectRoles.id, input.roleId), eq(projectRoles.projectId, p.id)));
    return { roleId: input.roleId };
  },
);

/* ---------- joining and leaving ---------- */

export const requestToJoin = action(requestToJoinSchema, async (input, { viewer, tx, afterCommit }) => {
  assertCan(viewer, "project.request_join");
  const { p, team, tv } = await loadProject(tx, input.projectId);
  if (p.status !== "active") throw new ConflictError("This project isn't taking new people right now.");
  if (team.some((m) => m.id === viewer.memberId)) throw new ConflictError("You're already on this team.");
  const [role] = await tx
    .select()
    .from(projectRoles)
    .where(and(eq(projectRoles.id, input.roleId), eq(projectRoles.projectId, p.id)))
    .limit(1);
  if (!role || role.status !== "open" || role.slots <= 0)
    throw new ConflictError("That role just filled up. Check the others.");
  const [existing] = await tx
    .select({ id: joinRequests.id })
    .from(joinRequests)
    .where(
      and(
        eq(joinRequests.projectId, p.id),
        eq(joinRequests.memberId, viewer.memberId),
        eq(joinRequests.status, "pending"),
      ),
    )
    .limit(1);
  if (existing) throw new ConflictError("You've already asked to join. The leads will get back to you.");
  let requestId: string;
  try {
    const [r] = await tx
      .insert(joinRequests)
      .values({ projectId: p.id, projectRoleId: role.id, memberId: viewer.memberId, message: input.message })
      .returning({ id: joinRequests.id });
    requestId = r!.id;
  } catch (err) {
    if (isUniqueViolation(err, "join_requests_pending_unique"))
      throw new ConflictError("You've already asked to join. The leads will get back to you.");
    throw err;
  }
  await notify(
    tx,
    {
      recipients: tv.leadIds,
      type: "project.join_request",
      title: `${viewer.name} wants to join “${p.title}”`,
      body: `As ${role.title}${input.message ? `: “${input.message}”` : "."}`,
      link: projectLink(p.slug, "#requests"),
      actorId: viewer.memberId,
      entity: { type: "project", id: p.id },
    },
    afterCommit,
  );
  return { requestId };
});

export const withdrawJoinRequest = action(
  z.object({ requestId: z.uuid() }),
  async (input, { viewer, tx, now }) => {
    const [r] = await tx
      .update(joinRequests)
      .set({ status: "withdrawn", decidedAt: now })
      .where(
        and(
          eq(joinRequests.id, input.requestId),
          eq(joinRequests.memberId, viewer.memberId),
          eq(joinRequests.status, "pending"),
        ),
      )
      .returning({ id: joinRequests.id });
    if (!r) throw new NotFoundError("That request isn't waiting any more.");
    return { requestId: r.id };
  },
);

/**
 * Leads (or council) accept or decline. Accepting adds the member with the role's title, takes a
 * slot, and marks the role filled at zero. The role row is locked so two accepts can't oversell it.
 */
export const decideJoinRequest = action(
  z.object({ requestId: z.uuid(), decision: z.enum(["accept", "decline"]) }),
  async (input, { viewer, tx, now, afterCommit }) => {
    const [r] = await tx.select().from(joinRequests).where(eq(joinRequests.id, input.requestId)).limit(1);
    if (!r) throw new NotFoundError("That request doesn't exist any more.");
    const { p, team, tv } = await loadProject(tx, r.projectId);
    if (!canDecideJoinRequest(viewer, tv))
      throw new ForbiddenError("Only the project's leads can decide join requests.");
    if (r.status !== "pending") throw new ConflictError("Someone already decided this request.");

    if (input.decision === "decline") {
      const [d] = await tx
        .update(joinRequests)
        .set({ status: "declined", decidedBy: viewer.memberId, decidedAt: now })
        .where(and(eq(joinRequests.id, r.id), eq(joinRequests.status, "pending")))
        .returning({ id: joinRequests.id });
      if (!d) throw new ConflictError("Someone already decided this request.");
      await notify(
        tx,
        {
          recipients: [r.memberId],
          type: "project.join_decided",
          title: `Your request to join “${p.title}” wasn't accepted`,
          body: "No hard feelings. There are more open roles on the board.",
          link: "/projects?tab=roles",
          actorId: viewer.memberId,
          entity: { type: "project", id: p.id },
        },
        afterCommit,
      );
      return { status: "declined" as const };
    }

    if (p.status !== "active" && p.status !== "paused")
      throw new ConflictError("This project isn't taking new people.");
    if (team.some((m) => m.id === r.memberId)) throw new ConflictError("They're already on the team.");
    let roleTitle: string | null = null;
    if (r.projectRoleId) {
      const [role] = await tx
        .select()
        .from(projectRoles)
        .where(eq(projectRoles.id, r.projectRoleId))
        .for("update");
      if (!role || role.status !== "open" || role.slots <= 0)
        throw new ConflictError("That role is full. Add a slot or reopen it first.");
      roleTitle = role.title;
      const slots = role.slots - 1;
      await tx
        .update(projectRoles)
        .set({ slots, status: slots <= 0 ? "filled" : "open" })
        .where(eq(projectRoles.id, role.id));
    }
    const [accepted] = await tx
      .update(joinRequests)
      .set({ status: "accepted", decidedBy: viewer.memberId, decidedAt: now })
      .where(and(eq(joinRequests.id, r.id), eq(joinRequests.status, "pending")))
      .returning({ id: joinRequests.id });
    if (!accepted) throw new ConflictError("Someone already decided this request.");
    await tx
      .insert(projectMembers)
      .values({ projectId: p.id, memberId: r.memberId, role: "member", roleTitle, joinedAt: now });

    const [joins] = await tx
      .select({ n: count() })
      .from(joinRequests)
      .where(and(eq(joinRequests.memberId, r.memberId), eq(joinRequests.status, "accepted")));
    if ((joins?.n ?? 0) >= 3)
      await awardBadge(tx, { memberId: r.memberId, badgeKey: "team_player" }, afterCommit);

    await notify(
      tx,
      {
        recipients: [r.memberId],
        type: "project.join_decided",
        title: `You're in: ${p.title} 🎉`,
        body: roleTitle ? `As ${roleTitle}. Say hi to the team.` : "Say hi to the team.",
        link: projectLink(p.slug),
        actorId: viewer.memberId,
        entity: { type: "project", id: p.id },
      },
      afterCommit,
    );
    return { status: "accepted" as const };
  },
);

/** Honorable members and council can mentor without taking a slot [D-029]. */
export const joinAsMentor = action(
  z.object({ projectId: z.uuid() }),
  async (input, { viewer, tx, now, afterCommit }) => {
    assertCan(viewer, "project.mentor", "Mentoring is for honorable members and council.");
    const { p, team, tv } = await loadProject(tx, input.projectId);
    if (p.status !== "active" && p.status !== "paused")
      throw new ConflictError("You can only mentor an active project.");
    if (team.some((m) => m.id === viewer.memberId)) throw new ConflictError("You're already on this team.");
    await tx
      .insert(projectMembers)
      .values({ projectId: p.id, memberId: viewer.memberId, role: "mentor", joinedAt: now });
    await notify(
      tx,
      {
        recipients: tv.leadIds,
        type: "project.join_request",
        title: `${viewer.name} is mentoring “${p.title}”`,
        body: "They joined the team as a mentor.",
        link: projectLink(p.slug),
        actorId: viewer.memberId,
        entity: { type: "project", id: p.id },
      },
      afterCommit,
    );
    return { slug: p.slug };
  },
);

/** Members can leave; leads must hand over first (docs/modules/03 §1). */
export const leaveProject = action(z.object({ projectId: z.uuid() }), async (input, { viewer, tx, now }) => {
  const { p, team, tv } = await loadProject(tx, input.projectId);
  const me = team.find((m) => m.id === viewer.memberId);
  if (!me) throw new ConflictError("You're not on this team.");
  if (me.role === "lead" && tv.leadIds.length <= 1) {
    throw new ConflictError(
      team.length > 1
        ? "Hand over lead to someone before you leave."
        : "You're the only one here. Archive the project instead.",
    );
  }
  await tx.update(projectMembers).set({ leftAt: now }).where(eq(projectMembers.id, me.rowId));
  return { slug: p.slug };
});

export const handOverLead = action(
  z.object({ projectId: z.uuid(), memberId: z.uuid(), stepDown: z.boolean().default(true) }),
  async (input, { viewer, tx, afterCommit }) => {
    const { p, team, tv } = await loadProject(tx, input.projectId);
    if (!canManageProject(viewer, tv))
      throw new ForbiddenError("Only the project's leads can hand over lead.");
    const target = team.find((m) => m.id === input.memberId);
    if (!target || target.role === "mentor")
      throw new ValidationError("Pick someone on the team.", { memberId: ["Pick someone on the team."] });
    if (target.role === "lead") throw new ConflictError("They're already a lead.");
    const me = team.find((m) => m.id === viewer.memberId);
    const steppingDown = input.stepDown && me?.role === "lead";
    if (tv.leadIds.length + 1 - (steppingDown ? 1 : 0) > MAX_LEADS) {
      throw new ConflictError(`A project can have at most ${MAX_LEADS} leads. Step down to hand over.`);
    }
    await tx.update(projectMembers).set({ role: "lead" }).where(eq(projectMembers.id, target.rowId));
    if (steppingDown && me)
      await tx.update(projectMembers).set({ role: "member" }).where(eq(projectMembers.id, me.rowId));
    await notify(
      tx,
      {
        recipients: [target.id],
        type: "project.join_decided",
        title: `You're now a lead on “${p.title}”`,
        body: steppingDown ? `${viewer.name} handed it over to you.` : `${viewer.name} made you a co-lead.`,
        link: projectLink(p.slug),
        actorId: viewer.memberId,
        entity: { type: "project", id: p.id },
      },
      afterCommit,
    );
    return { slug: p.slug };
  },
);

export const removeTeamMember = action(
  z.object({ projectId: z.uuid(), memberId: z.uuid() }),
  async (input, { viewer, tx, now }) => {
    const { team, tv } = await loadProject(tx, input.projectId);
    if (!canManageProject(viewer, tv))
      throw new ForbiddenError("Only the project's leads can change the team.");
    if (input.memberId === viewer.memberId) throw new ConflictError("Use “Leave project” to leave.");
    const target = team.find((m) => m.id === input.memberId);
    if (!target) throw new NotFoundError("They're not on the team.");
    if (target.role === "lead")
      throw new ConflictError("Leads can't be removed. They can hand over and leave.");
    await tx.update(projectMembers).set({ leftAt: now }).where(eq(projectMembers.id, target.rowId));
    return { memberId: input.memberId };
  },
);

/* ---------- milestones and updates ---------- */

async function assertTeamCanPost(tx: Tx, viewer: Viewer, projectId: string) {
  const loaded = await loadProject(tx, projectId);
  if (!canPostProjectUpdate(viewer, loaded.tv)) throw new ForbiddenError("Only the team can do that.");
  if (loaded.p.status === "proposed" || loaded.p.status === "rejected")
    throw new ConflictError("Wait for the council to approve the project first.");
  return loaded;
}

export const addMilestone = action(milestoneSchema, async (input, { viewer, tx, now }) => {
  const { p } = await assertTeamCanPost(tx, viewer, input.projectId);
  const [m] = await tx
    .insert(projectMilestones)
    .values({ projectId: p.id, title: input.title, dueDate: input.dueDate })
    .returning({ id: projectMilestones.id });
  await tx.update(projects).set({ updatedAt: now }).where(eq(projects.id, p.id));
  return { milestoneId: m!.id };
});

export const toggleMilestone = action(
  z.object({ projectId: z.uuid(), milestoneId: z.uuid(), done: z.boolean() }),
  async (input, { viewer, tx, now }) => {
    const { p } = await assertTeamCanPost(tx, viewer, input.projectId);
    const [m] = await tx
      .update(projectMilestones)
      .set({ doneAt: input.done ? now : null })
      .where(and(eq(projectMilestones.id, input.milestoneId), eq(projectMilestones.projectId, p.id)))
      .returning({ id: projectMilestones.id });
    if (!m) throw new NotFoundError("That milestone doesn't exist any more.");
    await tx.update(projects).set({ updatedAt: now }).where(eq(projects.id, p.id));
    return { done: input.done };
  },
);

export const deleteMilestone = action(
  z.object({ projectId: z.uuid(), milestoneId: z.uuid() }),
  async (input, { viewer, tx }) => {
    const { p, tv } = await loadProject(tx, input.projectId);
    if (!canManageProject(viewer, tv))
      throw new ForbiddenError("Only the project's leads can delete milestones.");
    await tx
      .delete(projectMilestones)
      .where(and(eq(projectMilestones.id, input.milestoneId), eq(projectMilestones.projectId, p.id)));
    return { milestoneId: input.milestoneId };
  },
);

export const postProjectUpdate = action(projectUpdateSchema, async (input, { viewer, tx, now }) => {
  const { p } = await assertTeamCanPost(tx, viewer, input.projectId);
  const [u] = await tx
    .insert(projectUpdates)
    .values({ projectId: p.id, authorId: viewer.memberId, bodyMd: input.bodyMd })
    .returning({ id: projectUpdates.id });
  await tx.update(projects).set({ updatedAt: now }).where(eq(projects.id, p.id));
  return { updateId: u!.id };
});

export const deleteProjectUpdate = action(z.object({ updateId: z.uuid() }), async (input, { viewer, tx }) => {
  const [u] = await tx.select().from(projectUpdates).where(eq(projectUpdates.id, input.updateId)).limit(1);
  if (!u) throw new NotFoundError("That update was already deleted.");
  const { tv } = await loadProject(tx, u.projectId);
  if (u.authorId !== viewer.memberId && !canManageProject(viewer, tv))
    throw new ForbiddenError("You can only delete your own updates.");
  await tx.delete(projectUpdates).where(eq(projectUpdates.id, u.id));
  return { updateId: u.id };
});

/* ---------- migration import (D-033) ---------- */

/**
 * Tech admin CSV import of ongoing projects. `dryRun` (the default) validates and returns the
 * preview without writing; the real run imports the valid rows and skips the rest. Re-running is
 * safe: a title that already exists is reported, not duplicated.
 */
export const importProjects = action(importProjectsSchema, async (input, { viewer, tx, now }) => {
  assertCan(viewer, "data.import", "Imports are for the tech admin.");
  const { rows, headerError } = parseProjectImport(input.csv);
  if (headerError) throw new ValidationError(headerError, { csv: [headerError] });
  if (rows.length === 0)
    throw new ValidationError("There are no rows under the header.", {
      csv: ["There are no rows under the header."],
    });
  if (rows.length > 300)
    throw new ValidationError("300 rows max per import. Split the file.", {
      csv: ["300 rows max per import. Split the file."],
    });

  const emails = [...new Set(rows.flatMap((r) => [...r.leadEmails, ...r.members.map((m) => m.email)]))];
  const found = emails.length
    ? await tx
        .select({ email: memberEmails.email, memberId: memberEmails.memberId, status: members.status })
        .from(memberEmails)
        .innerJoin(members, eq(members.id, memberEmails.memberId))
        .where(inArray(memberEmails.email, emails))
    : [];
  const byEmail = new Map(found.map((f) => [f.email, f]));
  const titles = [...new Set(rows.map((r) => r.title.toLowerCase()).filter(Boolean))];
  const existing = titles.length
    ? await tx
        .select({ title: projects.title })
        .from(projects)
        .where(inArray(sql<string>`lower(${projects.title})`, titles))
    : [];
  const existingTitles = new Set(existing.map((e) => e.title.toLowerCase()));
  const seenInFile = new Set<string>();

  for (const r of rows) {
    for (const email of [...r.leadEmails, ...r.members.map((m) => m.email)]) {
      const hit = byEmail.get(email);
      if (!hit) r.errors.push(`${email} isn't on the member list.`);
      else if (hit.status === "inactive") r.errors.push(`${email} is deactivated.`);
    }
    const key = r.title.toLowerCase();
    if (key && existingTitles.has(key)) r.errors.push(`A project called “${r.title}” already exists.`);
    if (key && seenInFile.has(key)) r.errors.push("This title appears twice in the file.");
    seenInFile.add(key);
    const ids = [...r.leadEmails, ...r.members.map((m) => m.email)]
      .map((e) => byEmail.get(e)?.memberId)
      .filter(Boolean);
    if (new Set(ids).size !== ids.length)
      r.errors.push("Someone appears twice in this row (two emails for one person?).");
  }

  const preview: ImportPreviewRow[] = rows.map((r) => ({
    line: r.line,
    title: r.title,
    kind: r.kind,
    status: r.status,
    leads: r.leadEmails,
    members: r.members.map(
      (m) => `${m.email}${m.role === "mentor" ? " (mentor)" : m.roleTitle ? ` (${m.roleTitle})` : ""}`,
    ),
    links: r.links.length,
    errors: r.errors,
  }));
  if (input.dryRun) return { rows: preview, created: 0 };

  const created: string[] = [];
  const takenSlugs = new Set<string>();
  for (const r of rows) {
    if (r.errors.length) continue;
    const slug = await uniqueSlug(tx, r.title, takenSlugs);
    takenSlugs.add(slug);
    const [p] = await tx
      .insert(projects)
      .values({
        slug,
        title: r.title,
        tagline: r.tagline,
        kind: r.kind,
        status: r.status,
        approvedBy: viewer.memberId,
        approvedAt: now,
        startedAt: now,
        completedAt: r.status === "completed" ? now : null,
      })
      .returning({ id: projects.id });
    if (!p) throw new Error("insert failed");
    const team = [
      ...r.leadEmails.map((e) => ({
        memberId: byEmail.get(e)!.memberId,
        role: "lead" as const,
        roleTitle: null,
      })),
      ...r.members.map((m) => ({
        memberId: byEmail.get(m.email)!.memberId,
        role: m.role,
        roleTitle: m.roleTitle,
      })),
    ];
    await tx.insert(projectMembers).values(team.map((t) => ({ projectId: p.id, ...t })));
    await replaceTags(tx, p.id, r.tags);
    await replaceLinks(
      tx,
      p.id,
      r.links.map((l) => ({ ...l, label: null })),
      now,
    );
    created.push(r.title);
  }
  await audit(tx, viewer.memberId, "project.import", "project", null, {
    after: { count: created.length, titles: created },
  });
  return { rows: preview, created: created.length };
});
