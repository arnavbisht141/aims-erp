import "server-only";
import { and, asc, count, desc, eq, exists, gt, isNull, notExists, or, sql } from "drizzle-orm";
import type { PersonRef } from "@/components/shared/person-chip";
import { audienceLabel } from "@/features/polls/audience";
import {
  canSeeResults,
  hiddenResultsReason,
  isPollClosed,
  pollResults,
  type OptionResult,
} from "@/features/polls/logic";
import type { ResultsVisibility } from "@/features/polls/schema";
import { can, type Viewer } from "@/server/authz/access";
import { canClosePoll } from "@/server/authz/policies";
import { db, type Queryable } from "@/server/db";
import { members, pollOptions, polls, pollVotes } from "@/server/db/schema";
import { audienceMemberIds, audienceVisibleSql, inAudience, isPollVisible } from "./audience";

/**
 * Polls DAL (docs/modules/07, privacy docs/03 §5.5). Results are gated here: when the viewer may
 * not see counts, they are never queried, let alone serialised. Ballots are never exposed; the
 * viewer gets counts plus their own choice only.
 */
export async function canViewPollById(v: Viewer, id: string, q: Queryable = db): Promise<boolean> {
  const [p] = await q
    .select({ audience: polls.audience, createdBy: polls.createdBy })
    .from(polls)
    .where(eq(polls.id, id))
    .limit(1);
  return !!p && isPollVisible(v, p);
}

/** Polls are for active members (or an audience that names their tier/year). Alumni watch unless invited. */
export function isInPollAudience(v: Viewer, p: { audience: Parameters<typeof inAudience>[1] }): boolean {
  return inAudience(v, p.audience, { includeAlumni: false });
}

const liveAccess = (v: Viewer) => can(v, "poll.view_live_results") || can(v, "poll.manage_any");

function visibleWhere(v: Viewer) {
  return or(eq(polls.createdBy, v.memberId), audienceVisibleSql(polls.audience, v));
}

export type PollListItem = {
  id: string;
  question: string;
  closed: boolean;
  closesAt: Date | null;
  closedAt: Date | null;
  createdAt: Date;
  outcome: string | null;
  voted: boolean;
  /** Whether this viewer can vote right now (open, in audience, not yet voted). */
  canVote: boolean;
  audienceLabel: string;
};

export async function listPolls(viewer: Viewer): Promise<PollListItem[]> {
  const now = new Date();
  const myVote = db
    .select({ one: sql`1` })
    .from(pollVotes)
    .where(and(eq(pollVotes.pollId, polls.id), eq(pollVotes.memberId, viewer.memberId)));
  const rows = await db
    .select({
      id: polls.id,
      question: polls.question,
      status: polls.status,
      closesAt: polls.closesAt,
      closedAt: polls.closedAt,
      createdAt: polls.createdAt,
      outcome: polls.outcome,
      audience: polls.audience,
      voted: exists(myVote).mapWith(Boolean),
    })
    .from(polls)
    .where(visibleWhere(viewer))
    .orderBy(
      sql`case when ${polls.status} = 'open' and (${polls.closesAt} is null or ${polls.closesAt} > ${now.toISOString()}::timestamptz) then 0 else 1 end`,
      desc(polls.createdAt),
    )
    .limit(200);
  return rows.map((r) => {
    const closed = isPollClosed(r, now);
    return {
      id: r.id,
      question: r.question,
      closed,
      closesAt: r.closesAt,
      closedAt: r.closedAt ?? (closed && r.closesAt ? r.closesAt : null),
      createdAt: r.createdAt,
      outcome: r.outcome,
      voted: Boolean(r.voted),
      canVote: !closed && !r.voted && can(viewer, "poll.vote") && isInPollAudience(viewer, r),
      audienceLabel: audienceLabel(r.audience),
    };
  });
}

export type PollDetail = {
  id: string;
  question: string;
  description: string;
  resultsVisibility: ResultsVisibility;
  audienceLabel: string;
  closesAt: Date | null;
  closed: boolean;
  closedAt: Date | null;
  outcome: string | null;
  createdAt: Date;
  createdBy: PersonRef | null;
  options: { id: string; label: string }[];
  myChoice: string | null;
  canVote: boolean;
  voteBlocked: "closed" | "voted" | "not_in_audience" | null;
  canClose: boolean;
  results: { total: number; options: OptionResult[]; leadingIds: string[] } | null;
  hiddenReason: "vote_first" | "after_close" | null;
  /** "31 of 180 voted": managers, the creator and live-results holders only. */
  participation: { voted: number; eligible: number } | null;
};

export async function getPoll(viewer: Viewer, id: string): Promise<PollDetail | null> {
  const [p] = await db
    .select({
      id: polls.id,
      question: polls.question,
      description: polls.description,
      resultsVisibility: polls.resultsVisibility,
      audience: polls.audience,
      closesAt: polls.closesAt,
      status: polls.status,
      outcome: polls.outcome,
      closedAt: polls.closedAt,
      createdAt: polls.createdAt,
      createdBy: polls.createdBy,
      creatorName: members.name,
      creatorAvatar: members.avatarUrl,
    })
    .from(polls)
    .leftJoin(members, eq(members.id, polls.createdBy))
    .where(eq(polls.id, id))
    .limit(1);
  if (!p || !isPollVisible(viewer, p)) return null;
  const now = new Date();

  const [options, [mine]] = await Promise.all([
    db
      .select({ id: pollOptions.id, label: pollOptions.label })
      .from(pollOptions)
      .where(eq(pollOptions.pollId, p.id))
      .orderBy(asc(pollOptions.position)),
    db
      .select({ optionId: pollVotes.optionId })
      .from(pollVotes)
      .where(and(eq(pollVotes.pollId, p.id), eq(pollVotes.memberId, viewer.memberId)))
      .limit(1),
  ]);

  const closed = isPollClosed(p, now);
  const hasVoted = !!mine;
  const access = {
    closed,
    visibility: p.resultsVisibility,
    hasVoted,
    isCreator: p.createdBy === viewer.memberId,
    liveAccess: liveAccess(viewer),
  };
  const inAud = isInPollAudience(viewer, p);
  const voteBlocked = closed
    ? "closed"
    : hasVoted
      ? "voted"
      : !inAud || !can(viewer, "poll.vote")
        ? "not_in_audience"
        : null;

  let results: PollDetail["results"] = null;
  if (canSeeResults(access)) {
    const counts = await db
      .select({ optionId: pollVotes.optionId, n: count() })
      .from(pollVotes)
      .where(eq(pollVotes.pollId, p.id))
      .groupBy(pollVotes.optionId);
    results = pollResults(options, new Map(counts.map((c) => [c.optionId, c.n])));
  }

  const canClose = canClosePoll(viewer, p);
  let participation: PollDetail["participation"] = null;
  if (canClose || liveAccess(viewer)) {
    const [[voted], eligible] = await Promise.all([
      db.select({ n: count() }).from(pollVotes).where(eq(pollVotes.pollId, p.id)),
      audienceMemberIds(db, p.audience, now, { includeAlumni: false }),
    ]);
    participation = { voted: voted?.n ?? 0, eligible: eligible.length };
  }

  return {
    id: p.id,
    question: p.question,
    description: p.description,
    resultsVisibility: p.resultsVisibility,
    audienceLabel: audienceLabel(p.audience),
    closesAt: p.closesAt,
    closed,
    closedAt: p.closedAt ?? (closed && p.closesAt ? p.closesAt : null),
    outcome: p.outcome,
    createdAt: p.createdAt,
    createdBy:
      p.createdBy && p.creatorName
        ? { id: p.createdBy, name: p.creatorName, avatarUrl: p.creatorAvatar }
        : null,
    options,
    myChoice: mine?.optionId ?? null,
    canVote: voteBlocked === null,
    voteBlocked,
    canClose,
    results,
    hiddenReason: hiddenResultsReason(access),
    participation,
  };
}

/** Home: "Polls waiting for your vote". Open, in your audience, not yet voted; closing soonest first. */
export async function getPollsAwaitingVote(
  viewer: Viewer,
): Promise<{ id: string; question: string; closesAt: Date | null }[]> {
  if (!can(viewer, "poll.vote")) return [];
  const now = new Date();
  const voted = db
    .select({ one: sql`1` })
    .from(pollVotes)
    .where(and(eq(pollVotes.pollId, polls.id), eq(pollVotes.memberId, viewer.memberId)));
  const rows = await db
    .select({ id: polls.id, question: polls.question, closesAt: polls.closesAt, audience: polls.audience })
    .from(polls)
    .where(
      and(
        eq(polls.status, "open"),
        or(isNull(polls.closesAt), gt(polls.closesAt, now)),
        visibleWhere(viewer),
        notExists(voted),
      ),
    )
    .orderBy(sql`${polls.closesAt} asc nulls last`, desc(polls.createdAt))
    .limit(20);
  return rows
    .filter((r) => isInPollAudience(viewer, r))
    .map((r) => ({ id: r.id, question: r.question, closesAt: r.closesAt }));
}
