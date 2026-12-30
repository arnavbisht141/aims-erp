import { ExternalLink, Pencil } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PersonChip } from "@/components/shared/person-chip";
import { Button } from "@/components/ui/button";
import { Card, CardSection } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status";
import { Comments } from "@/features/comments/comments";
import { StatusSegmented } from "@/features/learning/status-control";
import { AssignPanel } from "@/features/resources/assign-panel";
import { BookmarkButton, ReviewActions, WithdrawButton } from "@/features/resources/resource-actions";
import { REVIEW_DEFS, SiteMark } from "@/features/resources/resource-card";
import { formatDate, istDateString } from "@/lib/dates";
import { hostname } from "@/lib/format";
import { RESOURCE_TYPE_LABELS } from "@/lib/schemas/resources";
import { requireViewer } from "@/server/authz/viewer";
import { getAssignOptions, getResource } from "@/server/data/resources";

export const metadata: Metadata = { title: "Resource" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function ResourcePage(props: PageProps<"/resources/[id]">) {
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
  const r = await getResource(viewer, id);
  if (!r) notFound();
  const options = r.canAssign ? await getAssignOptions(viewer, r.id) : null;
  const today = istDateString(new Date());

  return (
    <article className="flex flex-col gap-6">
      <div>
        <Link href="/resources" className="text-sm text-fg-subtle hover:text-fg">
          ← Resources
        </Link>
      </div>

      <header className="flex flex-col gap-4">
        <div className="flex items-start gap-4">
          <SiteMark url={r.url} className="size-12 text-lg" />
          <div className="min-w-0 flex-1">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Chip tone="outline">{RESOURCE_TYPE_LABELS[r.type]}</Chip>
              <Chip>{r.topic}</Chip>
              {r.reviewStatus !== "published" ? <StatusBadge status={REVIEW_DEFS[r.reviewStatus]} /> : null}
            </div>
            <h1 className="font-display text-2xl leading-tight font-semibold tracking-tight text-balance sm:text-3xl">
              {r.title}
            </h1>
            <p className="mt-1 truncate text-fg-muted">
              {r.siteName ? `${r.siteName} · ${hostname(r.url)}` : hostname(r.url)}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild className="flex-1 sm:flex-none">
            <a href={r.url} target="_blank" rel="noreferrer">
              Open resource <ExternalLink aria-hidden />
            </a>
          </Button>
          {r.reviewStatus === "published" ? <BookmarkButton id={r.id} initial={r.bookmarked} /> : null}
          {r.canEdit ? (
            <Button asChild variant="secondary" size="icon" aria-label="Edit">
              <Link href={`/resources/${r.id}/edit`}>
                <Pencil />
              </Link>
            </Button>
          ) : null}
          {r.canWithdraw ? <WithdrawButton id={r.id} /> : null}
        </div>
      </header>

      {r.reviewStatus === "pending_review" ? (
        <Card className="border-warning/40 bg-warning-soft">
          <CardSection className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium">Waiting for review</p>
              <p className="text-sm text-fg-muted">
                {r.canReview
                  ? "Publish it to the library, or decline with a note."
                  : "Only you and reviewers can see it until it's published."}
              </p>
            </div>
            {r.canReview ? <ReviewActions id={r.id} title={r.title} /> : null}
          </CardSection>
        </Card>
      ) : null}
      {r.reviewStatus === "declined" ? (
        <Card>
          <CardSection>
            <p className="font-medium">Not published</p>
            <p className="mt-1 text-sm text-fg-muted">
              {r.declineReason ?? "A reviewer decided it wasn't a fit for the library this time."}
            </p>
          </CardSection>
        </Card>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          {r.description ? (
            <p className="max-w-prose text-lg leading-relaxed text-pretty">{r.description}</p>
          ) : null}
          {r.note ? (
            <figure className="max-w-prose border-l-2 border-accent pl-4">
              <blockquote className="leading-relaxed text-pretty">{r.note}</blockquote>
              <figcaption className="mt-2 text-sm text-fg-subtle">
                Why it&apos;s useful{r.submittedBy ? `, from ${r.submittedBy.name}` : ""}
              </figcaption>
            </figure>
          ) : null}
          <p className="flex flex-wrap items-center gap-2 text-sm text-fg-subtle">
            {r.submittedBy ? (
              <>
                Added by <PersonChip person={r.submittedBy} />
              </>
            ) : (
              "Added"
            )}
            <span>· {formatDate(r.createdAt)}</span>
          </p>
        </div>

        <aside className="flex flex-col gap-4">
          {r.myItem ? (
            <Card>
              <CardSection className="flex flex-col gap-3">
                <h2 className="text-base font-semibold">Your progress</h2>
                <StatusSegmented itemId={r.myItem.id} initial={r.myItem.status} />
                <Link href="/learning" className="text-sm text-accent-ink hover:underline">
                  See your whole learning list
                </Link>
              </CardSection>
            </Card>
          ) : null}
          {r.assignees !== null ? <AssignPanel r={r} options={options} today={today} /> : null}
        </aside>
      </div>

      <Comments viewer={viewer} parentType="resource" parentId={r.id} />
    </article>
  );
}
