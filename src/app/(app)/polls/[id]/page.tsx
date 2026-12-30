import { ArrowLeft, Gavel } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DeadlineBadge } from "@/components/shared/deadline-badge";
import { PersonChip } from "@/components/shared/person-chip";
import { RichText } from "@/components/shared/rich-text";
import { Chip } from "@/components/ui/chip";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { Comments } from "@/features/comments/comments";
import { PollBallot } from "@/features/polls/poll-ballot";
import { ClosePollButton, DeletePollButton } from "@/features/polls/poll-controls";
import { RESULTS_VISIBILITY_LABELS } from "@/features/polls/schema";
import { formatDate, formatDateTime } from "@/lib/dates";
import { requireViewer } from "@/server/authz/viewer";
import { getPoll } from "@/server/data/polls";

export const metadata: Metadata = { title: "Poll" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function PollPage(props: PageProps<"/polls/[id]">) {
  return (
    <div className="mx-auto max-w-2xl">
      <Link
        href="/polls"
        className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm text-fg-muted hover:text-fg"
      >
        <ArrowLeft className="size-4" aria-hidden /> All polls
      </Link>
      <Suspense fallback={<DetailSkeleton />}>
        <Content params={props.params} />
      </Suspense>
    </div>
  );
}

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const poll = await getPoll(viewer, id);
  if (!poll) notFound();
  const now = new Date();

  return (
    <article className="flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {poll.closed ? (
            <Chip tone="neutral" icon={<Gavel aria-hidden />}>
              Decided{poll.closedAt ? ` · ${formatDate(poll.closedAt)}` : ""}
            </Chip>
          ) : poll.closesAt ? (
            <DeadlineBadge deadline={poll.closesAt} now={now} />
          ) : (
            <Chip tone="outline">Open · no deadline</Chip>
          )}
          {poll.audienceLabel !== "Everyone" ? <Chip tone="outline">For {poll.audienceLabel}</Chip> : null}
        </div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          {poll.question}
        </h1>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-fg-subtle">
          {poll.createdBy ? <PersonChip person={poll.createdBy} subtle /> : null}
          <span>· {formatDate(poll.createdAt)}</span>
          {!poll.closed && poll.closesAt ? <span>· closes {formatDateTime(poll.closesAt)}</span> : null}
          {!poll.closed ? (
            <span>· results {RESULTS_VISIBILITY_LABELS[poll.resultsVisibility].label.toLowerCase()}</span>
          ) : null}
        </p>
        {poll.description ? <RichText text={poll.description} className="text-fg-muted" /> : null}
      </header>

      {poll.closed && poll.outcome ? (
        <section className="rounded-xl border border-border bg-surface p-4 sm:p-6" aria-label="Decision">
          <p className="mb-1 flex items-center gap-2 text-sm font-medium text-fg-subtle">
            <Gavel className="size-4" aria-hidden /> Decision
          </p>
          <p className="font-display text-lg font-semibold text-pretty">{poll.outcome}</p>
        </section>
      ) : null}

      <PollBallot poll={poll} />

      {poll.canClose ? (
        <div className="flex flex-wrap gap-2">
          <ClosePollButton pollId={poll.id} closed={poll.closed} outcome={poll.outcome} />
          <DeletePollButton pollId={poll.id} />
        </div>
      ) : null}

      <Comments viewer={viewer} parentType="poll" parentId={poll.id} />
    </article>
  );
}
