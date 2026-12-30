"use server";
import { and, eq } from "drizzle-orm";
import { firstName } from "@/lib/format";
import { isPollClosed } from "@/features/polls/logic";
import { castVoteSchema, closePollSchema, createPollSchema, deletePollSchema } from "@/features/polls/schema";
import { assertCan, can, type Viewer } from "@/server/authz/access";
import { canClosePoll } from "@/server/authz/policies";
import type { Tx } from "@/server/db";
import { comments, pollOptions, polls, pollVotes } from "@/server/db/schema";
import { audienceMemberIds, isPollVisible } from "@/server/data/audience";
import { isInPollAudience } from "@/server/data/polls";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  isUniqueViolation,
} from "@/server/errors";
import { audit } from "@/server/services/audit";
import { notify } from "@/server/services/notify";
import { action } from "./_action";

/**
 * Polls (docs/modules/07). Votes are single-choice and final: the server rejects closed polls,
 * foreign options and people outside the audience, and the DB's unique (poll, member) index
 * rejects a second vote even if every check above were bypassed.
 */

function shorten(text: string, max = 80): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

export const createPoll = action(createPollSchema, async (input, { viewer, tx, now, afterCommit }) => {
  assertCan(viewer, "poll.create", "Only council and poll managers can create polls.");
  if (input.closesAt && input.closesAt.getTime() <= now.getTime()) {
    throw new ValidationError("Check the highlighted fields.", {
      closesAt: ["Pick a closing time in the future."],
    });
  }
  const [p] = await tx
    .insert(polls)
    .values({
      question: input.question,
      description: input.description ?? "",
      resultsVisibility: input.resultsVisibility,
      audience: input.audience,
      closesAt: input.closesAt,
      createdBy: viewer.memberId,
    })
    .returning({ id: polls.id });
  if (!p) throw new Error("poll insert failed");
  await tx
    .insert(pollOptions)
    .values(input.options.map((label, position) => ({ pollId: p.id, label, position })));

  const recipients = await audienceMemberIds(tx, input.audience, now, { includeAlumni: false });
  await notify(
    tx,
    {
      recipients,
      type: "poll.open",
      title: `New poll: ${shorten(input.question)}`,
      body: `${firstName(viewer.name)} wants your take. One tap to vote.`,
      link: `/polls/${p.id}`,
      actorId: viewer.memberId,
      entity: { type: "poll", id: p.id },
    },
    afterCommit,
  );
  return { id: p.id };
});

async function loadPoll(tx: Tx, viewer: Viewer, pollId: string) {
  const [p] = await tx.select().from(polls).where(eq(polls.id, pollId)).limit(1);
  if (!p || !isPollVisible(viewer, p)) throw new NotFoundError("We couldn't find that poll.");
  return p;
}

export const castVote = action(castVoteSchema, async (input, { viewer, tx, now }) => {
  const p = await loadPoll(tx, viewer, input.pollId);
  if (isPollClosed(p, now)) throw new ConflictError("This poll has closed. No more votes.");
  if (!can(viewer, "poll.vote") || !isInPollAudience(viewer, p))
    throw new ForbiddenError("This poll isn't open to you.");
  const [option] = await tx
    .select({ id: pollOptions.id })
    .from(pollOptions)
    .where(and(eq(pollOptions.id, input.optionId), eq(pollOptions.pollId, p.id)))
    .limit(1);
  if (!option) throw new ValidationError("Pick one of the options.");
  const [existing] = await tx
    .select({ id: pollVotes.id })
    .from(pollVotes)
    .where(and(eq(pollVotes.pollId, p.id), eq(pollVotes.memberId, viewer.memberId)))
    .limit(1);
  if (existing) throw new ConflictError("You've already voted. Votes are final.");
  try {
    await tx
      .insert(pollVotes)
      .values({ pollId: p.id, optionId: option.id, memberId: viewer.memberId, votedAt: now });
  } catch (err) {
    // Two taps racing: the unique index has the final say.
    if (isUniqueViolation(err)) throw new ConflictError("You've already voted. Votes are final.");
    throw err;
  }
  return { pollId: p.id, optionId: option.id, resultsVisibility: p.resultsVisibility };
});

export const closePoll = action(closePollSchema, async (input, { viewer, tx, now, afterCommit }) => {
  const p = await loadPoll(tx, viewer, input.pollId);
  if (!canClosePoll(viewer, p))
    throw new ForbiddenError("Only the poll's creator or a poll manager can close it.");
  const wasClosed = p.status === "closed";
  const closedAt = p.closedAt ?? (p.closesAt && p.closesAt.getTime() <= now.getTime() ? p.closesAt : now);
  await tx
    .update(polls)
    .set({ status: "closed", closedAt, outcome: input.outcome })
    .where(eq(polls.id, p.id));
  if (!wasClosed) {
    const voters = await tx
      .select({ memberId: pollVotes.memberId })
      .from(pollVotes)
      .where(eq(pollVotes.pollId, p.id));
    await notify(
      tx,
      {
        recipients: voters.map((v) => v.memberId),
        type: "poll.closed",
        title: `Results are in: ${shorten(p.question)}`,
        body: input.outcome ? shorten(input.outcome, 140) : null,
        link: `/polls/${p.id}`,
        actorId: viewer.memberId,
        entity: { type: "poll", id: p.id },
      },
      afterCommit,
    );
  }
  return { id: p.id, wasClosed };
});

export const deletePoll = action(deletePollSchema, async (input, { viewer, tx }) => {
  const p = await loadPoll(tx, viewer, input.pollId);
  if (!canClosePoll(viewer, p))
    throw new ForbiddenError("Only the poll's creator or a poll manager can delete it.");
  const votes = await tx.select({ id: pollVotes.id }).from(pollVotes).where(eq(pollVotes.pollId, p.id));
  await tx.delete(comments).where(and(eq(comments.parentType, "poll"), eq(comments.parentId, p.id)));
  await tx.delete(polls).where(eq(polls.id, p.id));
  // Deleting a poll throws away votes, so it leaves a trace.
  await audit(tx, viewer.memberId, "poll.delete", "poll", p.id, {
    before: { question: p.question, status: p.status, votes: votes.length },
  });
  return { id: p.id };
});
