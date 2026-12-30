import { EyeOff, ExternalLink, Pencil } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DeadlineBadge } from "@/components/shared/deadline-badge";
import { RichText } from "@/components/shared/rich-text";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { Comments } from "@/features/comments/comments";
import { ApplicationTracker } from "@/features/opportunities/application-tracker";
import {
  ApplicantsCard,
  OpportunityFacts,
  ReportsCard,
  TeamCard,
} from "@/features/opportunities/detail-panels";
import { locationLine, TypeTile } from "@/features/opportunities/meta";
import { OpportunityMenu } from "@/features/opportunities/opportunity-menu";
import { SaveButton } from "@/features/opportunities/save-button";
import { OPPORTUNITY_TYPE_LABELS, TEAM_TYPES } from "@/lib/schemas/opportunities";
import { requireViewer } from "@/server/authz/viewer";
import { getOpportunity } from "@/server/data/opportunities";

export const metadata: Metadata = { title: "Opportunity" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function OpportunityPage(props: PageProps<"/opportunities/[id]">) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <Detail params={props.params} />
    </Suspense>
  );
}

async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const now = new Date();
  const o = await getOpportunity(viewer, id, now);
  if (!o) notFound();
  const isPoster = o.postedBy?.id === viewer.memberId;

  return (
    <article className="flex flex-col gap-6">
      <div>
        <Link href="/opportunities" className="text-sm text-fg-subtle hover:text-fg">
          ← Opportunities
        </Link>
      </div>

      <header className="flex flex-col gap-4">
        <div className="flex items-start gap-4">
          <TypeTile type={o.type} className="size-12" />
          <div className="min-w-0 flex-1">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Chip tone="outline">{OPPORTUNITY_TYPE_LABELS[o.type]}</Chip>
              <DeadlineBadge deadline={o.deadline} now={now} />
              {o.hidden ? (
                <Chip tone="warning" icon={<EyeOff aria-hidden />}>
                  Hidden
                </Chip>
              ) : null}
            </div>
            <h1 className="font-display text-2xl leading-tight font-semibold tracking-tight text-balance sm:text-3xl">
              {o.title}
            </h1>
            <p className="mt-1 text-fg-muted">
              {o.organisation} · {locationLine(o.locationKind, o.locationText)}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild className="flex-1 sm:flex-none">
            <a href={o.link} target="_blank" rel="noreferrer">
              {o.expired ? "Open link" : "Apply"} <ExternalLink aria-hidden />
            </a>
          </Button>
          <SaveButton id={o.id} initialSaved={o.saved} hasDeadline={!!o.deadline && !o.expired} />
          {o.canEdit ? (
            <Button asChild variant="secondary" size="icon" aria-label="Edit">
              <Link href={`/opportunities/${o.id}/edit`}>
                <Pencil />
              </Link>
            </Button>
          ) : null}
          <OpportunityMenu
            id={o.id}
            canReport={!isPoster}
            canModerate={o.canModerate}
            hidden={o.hidden}
            myReport={o.myReport}
          />
        </div>
      </header>

      {o.hidden ? (
        <div role="status" className="rounded-xl border border-warning/40 bg-warning-soft p-4 text-sm">
          <p className="font-medium text-fg">Hidden by a moderator</p>
          <p className="mt-1 text-fg-muted">
            {o.hiddenReason ?? "No reason given."}{" "}
            {isPoster ? "Only you and moderators" : "Only the poster and moderators"} can see this post.
          </p>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="lg:col-start-2 lg:row-start-1">
          <ApplicationTracker
            opportunityId={o.id}
            title={o.title}
            type={o.type}
            initial={
              o.myApplication
                ? { status: o.myApplication.status, sharePublicly: o.myApplication.sharePublicly }
                : null
            }
          />
        </div>
        <div className="flex min-w-0 flex-col gap-6 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          {o.descriptionMd.trim() ? (
            <RichText text={o.descriptionMd} className="max-w-prose" />
          ) : (
            <p className="text-fg-muted">No details here. The link has everything.</p>
          )}
          <OpportunityFacts o={o} now={now} />
        </div>
        <div className="flex flex-col gap-4 lg:col-start-2 lg:row-start-2">
          <ApplicantsCard o={o} />
          {TEAM_TYPES.includes(o.type) && !o.expired ? <TeamCard o={o} /> : null}
          {o.reports ? <ReportsCard reports={o.reports} /> : null}
        </div>
      </div>

      <Comments viewer={viewer} parentType="opportunity" parentId={o.id} />
    </article>
  );
}
