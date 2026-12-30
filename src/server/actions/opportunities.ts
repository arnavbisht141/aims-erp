"use server";
import { and, eq, isNull, sql } from "drizzle-orm";
import { AUDIENCE_ALL } from "@/lib/audience";
import {
  OPPORTUNITY_TYPE_LABELS,
  TEAM_TYPES,
  applicationStatusSchema,
  canonicalLink,
  checkLinkSchema,
  createOpportunitySchema,
  deadlineFromDate,
  hideOpportunitySchema,
  reportOpportunitySchema,
  saveOpportunitySchema,
  shareWinSchema,
  updateOpportunitySchema,
  type OpportunityType,
} from "@/lib/schemas/opportunities";
import { assertCan } from "@/server/authz/access";
import { canEditOpportunity } from "@/server/authz/policies";
import { findRecentDuplicateOpportunity, isOpportunityVisible } from "@/server/data/opportunities";
import type { Tx } from "@/server/db";
import {
  announcements,
  opportunities,
  opportunityApplications,
  opportunityReports,
  opportunitySaves,
} from "@/server/db/schema";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { audit } from "@/server/services/audit";
import { awardBadge, type BadgeKey } from "@/server/services/badges";
import { fetchLinkPreview } from "@/server/services/link-preview";
import type { ActionContext } from "./_action";
import { action } from "./_action";
import type { z } from "zod";

/**
 * Opportunities actions (docs/modules/04). Anyone can post [D-021, D-022]; posts publish
 * immediately; moderators (`opportunity.moderate`) edit or hide; applications are private to the
 * applicant and `opportunity.view_applications`, and become public only when the applicant shares
 * a win [D-028, 03 §5.6].
 */

type Fields = z.output<typeof createOpportunitySchema>;

function columns(input: Fields) {
  return {
    link: canonicalLink(input.link),
    title: input.title,
    organisation: input.organisation,
    type: input.type,
    deadline: input.deadline ? deadlineFromDate(input.deadline) : null,
    locationKind: input.locationKind,
    locationText: input.locationKind === "remote" ? null : input.locationText,
    eligibilityText: input.eligibilityText,
    eligibleYears: input.eligibleYears,
    stipendText: input.stipendText,
    descriptionMd: input.descriptionMd,
    tags: input.tags,
  };
}

async function loadVisible(tx: Tx, viewer: ActionContext["viewer"], id: string) {
  const [o] = await tx.select().from(opportunities).where(eq(opportunities.id, id)).limit(1);
  if (!o || !isOpportunityVisible(viewer, o))
    throw new NotFoundError("That opportunity isn't around anymore.");
  return o;
}

/** Scout: 5 posted opportunities that weren't hidden (docs/modules/10 §2). Idempotent. */
async function maybeAwardScout(tx: Tx, memberId: string, afterCommit: ActionContext["afterCommit"]) {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(opportunities)
    .where(and(eq(opportunities.postedBy, memberId), isNull(opportunities.hiddenAt)));
  if (Number(row?.n ?? 0) >= 5) await awardBadge(tx, { memberId, badgeKey: "scout" }, afterCommit);
}

/**
 * Paste-a-link helper for the post form: duplicate warning (same link in the last 60 days) and
 * a server-side title/site-name preview to prefill the form.
 */
export const checkOpportunityLink = action(checkLinkSchema, async ({ link }, { viewer, tx, now }) => {
  const [duplicate, preview] = await Promise.all([
    findRecentDuplicateOpportunity(viewer, link, { now, q: tx }),
    fetchLinkPreview(link),
  ]);
  return { duplicate, preview: preview ? { title: preview.title, siteName: preview.siteName } : null };
});

export const createOpportunity = action(
  createOpportunitySchema,
  async (input, { viewer, tx, now, afterCommit }) => {
    assertCan(viewer, "opportunity.post", "Posting opportunities isn't open to you yet.");
    if (input.deadline && deadlineFromDate(input.deadline).getTime() <= now.getTime()) {
      throw new ValidationError("Check the highlighted fields.", {
        deadline: ["That date has passed. Pick a future deadline, or leave it empty if it's rolling."],
      });
    }
    const [row] = await tx
      .insert(opportunities)
      .values({ ...columns(input), postedBy: viewer.memberId })
      .returning({ id: opportunities.id });
    await maybeAwardScout(tx, viewer.memberId, afterCommit);
    return { id: row!.id };
  },
);

export const updateOpportunity = action(updateOpportunitySchema, async (input, { viewer, tx }) => {
  const before = await loadVisible(tx, viewer, input.id);
  if (!canEditOpportunity(viewer, before))
    throw new ForbiddenError("Only the poster or a moderator can edit this.");
  const next = columns(input);
  await tx.update(opportunities).set(next).where(eq(opportunities.id, input.id));
  if (before.postedBy !== viewer.memberId) {
    await audit(tx, viewer.memberId, "opportunity.moderate_edit", "opportunity", input.id, {
      before: { title: before.title, link: before.link, deadline: before.deadline },
      after: { title: next.title, link: next.link, deadline: next.deadline },
    });
  }
  return { id: input.id };
});

/** Moderators hide (with an optional reason shown to the poster) or unhide a post. Audited. */
export const setOpportunityHidden = action(
  hideOpportunitySchema,
  async ({ id, hidden, reason }, { viewer, tx, now }) => {
    assertCan(viewer, "opportunity.moderate", "Only moderators can hide posts.");
    const [before] = await tx.select().from(opportunities).where(eq(opportunities.id, id)).limit(1);
    if (!before) throw new NotFoundError();
    await tx
      .update(opportunities)
      .set(
        hidden
          ? { hiddenAt: now, hiddenBy: viewer.memberId, hiddenReason: reason }
          : { hiddenAt: null, hiddenBy: null, hiddenReason: null },
      )
      .where(eq(opportunities.id, id));
    await audit(tx, viewer.memberId, hidden ? "opportunity.hide" : "opportunity.unhide", "opportunity", id, {
      before: { hiddenAt: before.hiddenAt, hiddenReason: before.hiddenReason },
      after: hidden ? { hiddenAt: now, hiddenReason: reason } : { hiddenAt: null },
    });
    return { id, hidden };
  },
);

export const reportOpportunity = action(reportOpportunitySchema, async ({ id, reason }, { viewer, tx }) => {
  const o = await loadVisible(tx, viewer, id);
  if (o.postedBy === viewer.memberId) throw new ValidationError("You posted this one. Edit it instead.");
  await tx
    .insert(opportunityReports)
    .values({ opportunityId: id, memberId: viewer.memberId, reason })
    .onConflictDoUpdate({
      target: [opportunityReports.opportunityId, opportunityReports.memberId],
      set: { reason },
    });
  return { id, reason };
});

/** Save ⭐ = deadline reminders 3 days and 1 day before (sent by the daily cron, module 10). */
export const setOpportunitySaved = action(saveOpportunitySchema, async ({ id, saved }, { viewer, tx }) => {
  await loadVisible(tx, viewer, id);
  if (saved) {
    await tx
      .insert(opportunitySaves)
      .values({ opportunityId: id, memberId: viewer.memberId })
      .onConflictDoNothing();
  } else {
    await tx
      .delete(opportunitySaves)
      .where(and(eq(opportunitySaves.opportunityId, id), eq(opportunitySaves.memberId, viewer.memberId)));
  }
  return { id, saved };
});

/**
 * Track your own application. `null` stops tracking. Marking "selected" asks the client to offer
 * "Share the win?"; nothing becomes public without that second, explicit step.
 */
export const setApplicationStatus = action(
  applicationStatusSchema,
  async ({ opportunityId, status }, { viewer, tx, now }) => {
    await loadVisible(tx, viewer, opportunityId);
    if (status === null) {
      await tx
        .delete(opportunityApplications)
        .where(
          and(
            eq(opportunityApplications.opportunityId, opportunityId),
            eq(opportunityApplications.memberId, viewer.memberId),
          ),
        );
      return { status: null, promptShare: false };
    }
    const [row] = await tx
      .insert(opportunityApplications)
      .values({ opportunityId, memberId: viewer.memberId, status })
      .onConflictDoUpdate({
        target: [opportunityApplications.opportunityId, opportunityApplications.memberId],
        set: { status, updatedAt: now },
      })
      .returning({ sharePublicly: opportunityApplications.sharePublicly });
    return { status, promptShare: status === "selected" && !row?.sharePublicly };
  },
);

function badgeFor(type: OpportunityType): BadgeKey | null {
  if (type === "internship" || type === "job") return "got_the_internship";
  if (type === "hackathon" || type === "competition") return "hackathon_winner";
  return null;
}

/**
 * "Share the win? 🎉" (module 04, D-028): the applicant opts in, so their outcome becomes public:
 * a celebration post on Home (announcement kind "win") and the matching achievement badge.
 */
export const shareWin = action(shareWinSchema, async ({ opportunityId }, { viewer, tx, afterCommit }) => {
  const o = await loadVisible(tx, viewer, opportunityId);
  const [app] = await tx
    .select({
      id: opportunityApplications.id,
      status: opportunityApplications.status,
      sharePublicly: opportunityApplications.sharePublicly,
    })
    .from(opportunityApplications)
    .where(
      and(
        eq(opportunityApplications.opportunityId, opportunityId),
        eq(opportunityApplications.memberId, viewer.memberId),
      ),
    )
    .limit(1);
  if (!app || app.status !== "selected") throw new ValidationError("Mark yourself as selected first.");
  if (app.sharePublicly) throw new ConflictError("You've already shared this one. Congrats again!");

  await tx
    .update(opportunityApplications)
    .set({ sharePublicly: true })
    .where(eq(opportunityApplications.id, app.id));
  const team = TEAM_TYPES.includes(o.type);
  const [post] = await tx
    .insert(announcements)
    .values({
      kind: "win",
      audience: AUDIENCE_ALL,
      title: team ? `${viewer.name} won at ${o.title}` : `${viewer.name} was selected for ${o.title}`,
      bodyMd: `${o.organisation} · ${OPPORTUNITY_TYPE_LABELS[o.type]}. Found on the AIMS opportunities board. Go say congrats 🎉`,
      ctaLabel: "See the opportunity",
      ctaUrl: `/opportunities/${o.id}`,
      authorId: viewer.memberId,
    })
    .returning({ id: announcements.id });
  const badge = badgeFor(o.type);
  if (badge)
    await awardBadge(
      tx,
      { memberId: viewer.memberId, badgeKey: badge, message: `${o.title} · ${o.organisation}` },
      afterCommit,
    );
  return { announcementId: post!.id, badge };
});
