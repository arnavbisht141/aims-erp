import { CircleCheck, Gavel, Plus, Vote } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DeadlineBadge } from "@/components/shared/deadline-badge";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { ListGroup, ListRow } from "@/components/ui/list-row";
import { PageHeader, SectionHeader } from "@/components/ui/page-header";
import { ListSkeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/dates";
import { can } from "@/server/authz/access";
import { requireViewer } from "@/server/authz/viewer";
import { listPolls, type PollListItem } from "@/server/data/polls";

export const metadata: Metadata = { title: "Polls" };

const DESCRIPTION = "Quick decisions without a Google Form. Closed polls keep their decision record.";

export default function PollsPage() {
  return (
    <>
      <Suspense fallback={<PageHeader title="Polls" description={DESCRIPTION} />}>
        <Header />
      </Suspense>
      <Suspense fallback={<ListSkeleton rows={5} />}>
        <Content />
      </Suspense>
    </>
  );
}

async function Header() {
  const viewer = await requireViewer();
  return (
    <PageHeader
      title="Polls"
      description={DESCRIPTION}
      actions={
        can(viewer, "poll.create") ? (
          <Button asChild>
            <Link href="/polls/new">
              <Plus /> New poll
            </Link>
          </Button>
        ) : null
      }
    />
  );
}

function VoteChip({ p }: { p: PollListItem }) {
  if (p.voted)
    return (
      <Chip tone="success" icon={<CircleCheck aria-hidden />}>
        You voted
      </Chip>
    );
  if (p.canVote) return <Chip tone="accent">Not voted yet</Chip>;
  return null;
}

async function Content() {
  const viewer = await requireViewer();
  const polls = await listPolls(viewer);
  const now = new Date();
  const open = polls.filter((p) => !p.closed);
  const decided = polls.filter((p) => p.closed);

  if (polls.length === 0) {
    return (
      <EmptyState
        icon={Vote}
        title="No polls yet"
        body="When council needs a quick decision, it'll show up here."
      />
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <section>
        <SectionHeader title="Open" count={open.length} />
        {open.length === 0 ? (
          <p className="text-sm text-fg-subtle">Nothing to vote on right now.</p>
        ) : (
          <ListGroup>
            {open.map((p) => (
              <ListRow
                key={p.id}
                href={`/polls/${p.id}`}
                leading={
                  <span className="flex size-10 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
                    <Vote className="size-5" aria-hidden />
                  </span>
                }
                title={p.question}
                meta={
                  <span className="flex flex-wrap items-center gap-2">
                    {p.closesAt ? (
                      <DeadlineBadge deadline={p.closesAt} now={now} />
                    ) : (
                      <span>No deadline</span>
                    )}
                    {p.audienceLabel !== "Everyone" ? <span>· {p.audienceLabel}</span> : null}
                  </span>
                }
                trailing={<VoteChip p={p} />}
              />
            ))}
          </ListGroup>
        )}
      </section>

      {decided.length ? (
        <section>
          <SectionHeader title="Decided" count={decided.length} />
          <ListGroup>
            {decided.map((p) => (
              <ListRow
                key={p.id}
                href={`/polls/${p.id}`}
                leading={
                  <span className="flex size-10 items-center justify-center rounded-xl bg-surface-sunken text-fg-muted">
                    <Gavel className="size-5" aria-hidden />
                  </span>
                }
                title={p.question}
                meta={p.outcome ? p.outcome : `Closed ${p.closedAt ? formatDate(p.closedAt) : ""}`}
                trailing={p.voted ? <Chip tone="outline">Voted</Chip> : null}
              />
            ))}
          </ListGroup>
        </section>
      ) : null}
    </div>
  );
}
