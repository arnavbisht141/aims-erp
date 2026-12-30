"use server";
import { and, eq, inArray, sql } from "drizzle-orm";
import { formatDate } from "@/lib/dates";
import { canonicalLink } from "@/lib/schemas/opportunities";
import {
  assignResourceSchema,
  bookmarkResourceSchema,
  checkResourceLinkSchema,
  resourceIdSchema,
  reviewResourceSchema,
  suggestResourceSchema,
  updateResourceSchema,
} from "@/lib/schemas/resources";
import { assertCan, can } from "@/server/authz/access";
import { canEditResource } from "@/server/authz/policies";
import { resolveTier, yearOfStudy } from "@/server/authz/tier";
import { findDuplicateResource, isResourceVisible } from "@/server/data/resources";
import { loadSettings } from "@/server/data/settings";
import type { Tx } from "@/server/db";
import { learningItems, members, resourceBookmarks, resources } from "@/server/db/schema";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { awardBadge } from "@/server/services/badges";
import { fetchLinkPreview } from "@/server/services/link-preview";
import { notify } from "@/server/services/notify";
import type { ActionContext } from "./_action";
import { action } from "./_action";

/**
 * Resources library actions (docs/modules/05). Anyone suggests → reviewers publish or decline;
 * reviewers' own suggestions publish immediately; assigners create learning items for people or
 * groups (duplicates skipped silently).
 */

async function loadVisible(tx: Tx, viewer: ActionContext["viewer"], id: string) {
  const [r] = await tx.select().from(resources).where(eq(resources.id, id)).limit(1);
  if (!r || !isResourceVisible(viewer, r)) throw new NotFoundError("That resource isn't around anymore.");
  return r;
}

/** Curator: 5 published resources (docs/modules/10 §2). Idempotent. */
async function maybeAwardCurator(tx: Tx, memberId: string, afterCommit: ActionContext["afterCommit"]) {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(resources)
    .where(and(eq(resources.submittedBy, memberId), eq(resources.reviewStatus, "published")));
  if (Number(row?.n ?? 0) >= 5) await awardBadge(tx, { memberId, badgeKey: "curator" }, afterCommit);
}

async function assertTopic(tx: Tx, topic: string, current?: string) {
  const { resourceTopics } = await loadSettings(tx);
  if (topic !== current && !resourceTopics.includes(topic)) {
    throw new ValidationError("Check the highlighted fields.", { topic: ["Choose a topic from the list."] });
  }
}

/** Duplicate-URL warning and a server-side title preview for the suggest form. */
export const checkResourceLink = action(checkResourceLinkSchema, async ({ url }, { viewer, tx }) => {
  const [duplicate, preview] = await Promise.all([
    findDuplicateResource(viewer, url, { q: tx }),
    fetchLinkPreview(url),
  ]);
  return { duplicate, preview: preview ? { title: preview.title, siteName: preview.siteName } : null };
});

export const suggestResource = action(
  suggestResourceSchema,
  async (input, { viewer, tx, now, afterCommit }) => {
    assertCan(viewer, "resource.suggest");
    await assertTopic(tx, input.topic);
    // Site name for the card, fetched on submit with a short timeout (usually a cache hit from the
    // link check). A slow or blocked site just means no site name.
    const preview = await fetchLinkPreview(input.url, { timeoutMs: 2000 });
    const reviewer = can(viewer, "resource.review");
    const [row] = await tx
      .insert(resources)
      .values({
        title: input.title,
        url: canonicalLink(input.url),
        type: input.type,
        topic: input.topic,
        description: input.description,
        note: input.note,
        siteName: preview?.siteName ?? null,
        submittedBy: viewer.memberId,
        // Reviewers' own submissions publish immediately (module 05).
        reviewStatus: reviewer ? "published" : "pending_review",
        reviewedBy: reviewer ? viewer.memberId : null,
        reviewedAt: reviewer ? now : null,
      })
      .returning({ id: resources.id });
    if (reviewer) await maybeAwardCurator(tx, viewer.memberId, afterCommit);
    return { id: row!.id, published: reviewer };
  },
);

export const updateResource = action(updateResourceSchema, async (input, { viewer, tx }) => {
  const before = await loadVisible(tx, viewer, input.id);
  if (!canEditResource(viewer, before))
    throw new ForbiddenError("Only the submitter (while it's pending) or a reviewer can edit this.");
  await assertTopic(tx, input.topic, before.topic);
  const url = canonicalLink(input.url);
  const siteName =
    url === before.url
      ? before.siteName
      : ((await fetchLinkPreview(url, { timeoutMs: 2000 }))?.siteName ?? null);
  await tx
    .update(resources)
    .set({
      title: input.title,
      url,
      type: input.type,
      topic: input.topic,
      description: input.description,
      note: input.note,
      siteName,
    })
    .where(eq(resources.id, input.id));
  return { id: input.id };
});

/** Publish or decline a pending suggestion. The submitter hears about it either way. */
export const reviewResource = action(
  reviewResourceSchema,
  async ({ id, decision, reason }, { viewer, tx, now, afterCommit }) => {
    assertCan(viewer, "resource.review", "Only reviewers can publish or decline suggestions.");
    const r = await loadVisible(tx, viewer, id);
    if (r.reviewStatus !== "pending_review") throw new ConflictError("Someone already reviewed this one.");
    const published = decision === "publish";
    await tx
      .update(resources)
      .set({
        reviewStatus: published ? "published" : "declined",
        declineReason: published ? null : reason,
        reviewedBy: viewer.memberId,
        reviewedAt: now,
      })
      .where(eq(resources.id, id));
    if (r.submittedBy) {
      await notify(
        tx,
        {
          recipients: [r.submittedBy],
          type: "resource.reviewed",
          title: published
            ? `Your resource is live: ${r.title}`
            : `Your suggestion wasn't published: ${r.title}`,
          body: published
            ? "It's in the library now. Thanks for sharing."
            : (reason ?? "It didn't make it into the library this time."),
          link: `/resources/${id}`,
          actorId: viewer.memberId,
          entity: { type: "resource", id },
        },
        afterCommit,
      );
      if (published) await maybeAwardCurator(tx, r.submittedBy, afterCommit);
    }
    return { id, reviewStatus: published ? ("published" as const) : ("declined" as const) };
  },
);

/** The submitter can take back a suggestion that hasn't been reviewed yet. */
export const withdrawResource = action(resourceIdSchema, async ({ id }, { viewer, tx }) => {
  const r = await loadVisible(tx, viewer, id);
  if (r.submittedBy !== viewer.memberId || r.reviewStatus !== "pending_review") {
    throw new ForbiddenError("Only pending suggestions can be withdrawn, by the person who made them.");
  }
  await tx.delete(resources).where(eq(resources.id, id));
  return { id };
});

export const setResourceBookmark = action(
  bookmarkResourceSchema,
  async ({ id, bookmarked }, { viewer, tx }) => {
    await loadVisible(tx, viewer, id);
    if (bookmarked) {
      await tx
        .insert(resourceBookmarks)
        .values({ resourceId: id, memberId: viewer.memberId })
        .onConflictDoNothing();
    } else {
      await tx
        .delete(resourceBookmarks)
        .where(and(eq(resourceBookmarks.resourceId, id), eq(resourceBookmarks.memberId, viewer.memberId)));
    }
    return { id, bookmarked };
  },
);

/**
 * Assign a published resource to a group or to picked people (module 05). Groups are resolved on
 * the server from derived tiers, never sent by the client. Each target gets one learning item;
 * anyone who already has it is skipped silently (partial unique index on member + resource).
 */
export const assignResource = action(
  assignResourceSchema,
  async ({ resourceId, group, memberIds, dueDate }, { viewer, tx, now, afterCommit }) => {
    assertCan(viewer, "resource.assign", "Assigning resources is for co-heads, council and curators.");
    const r = await loadVisible(tx, viewer, resourceId);
    if (r.reviewStatus !== "published")
      throw new ValidationError("Only published resources can be assigned.");

    const { rollover } = await loadSettings(tx);
    const people = await tx
      .select({
        id: members.id,
        gradYear: members.gradYear,
        tierOverride: members.tierOverride,
        tierOverrideUntil: members.tierOverrideUntil,
      })
      .from(members)
      .where(
        and(eq(members.status, "active"), group === "custom" ? inArray(members.id, memberIds) : undefined),
      );
    const targets = people.filter((p) => {
      if (yearOfStudy(p.gradYear, now, rollover) === null) return false; // graduated
      if (group === "custom") return true;
      const tier = resolveTier(p, now, rollover);
      return group === "first_years" ? tier === "member" : tier === "core";
    });
    if (targets.length === 0) throw new ValidationError("There's nobody to assign this to in that group.");

    const inserted = await tx
      .insert(learningItems)
      .values(
        targets.map((m) => ({
          memberId: m.id,
          kind: "resource" as const,
          resourceId,
          title: r.title,
          dueDate,
          assignedBy: viewer.memberId,
        })),
      )
      .onConflictDoNothing()
      .returning({ memberId: learningItems.memberId });

    await notify(
      tx,
      {
        recipients: inserted.map((i) => i.memberId),
        type: "learning.assigned",
        title: `New on your learning list: ${r.title}`,
        body: dueDate ? `Due ${formatDate(`${dueDate}T12:00:00+05:30`)}.` : null,
        link: "/learning",
        actorId: viewer.memberId,
        entity: { type: "resource", id: resourceId },
      },
      afterCommit,
    );
    return { assigned: inserted.length, skipped: targets.length - inserted.length };
  },
);
