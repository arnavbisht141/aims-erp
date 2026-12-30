import { ArrowLeft, CalendarDays, ExternalLink, FolderKanban, PartyPopper } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PersonChip } from "@/components/shared/person-chip";
import { RichText } from "@/components/shared/rich-text";
import { Chip } from "@/components/ui/chip";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status";
import { ContentActions } from "@/features/content/content-form";
import { CONTENT_PLATFORM_LABELS } from "@/features/content/schema";
import { CONTENT_STATUS_DEFS } from "@/features/content/status";
import { formatDateTime } from "@/lib/dates";
import { requireViewer } from "@/server/authz/viewer";
import { getContentItem } from "@/server/data/content";

export const metadata: Metadata = { title: "Content" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function ContentItemPage(props: PageProps<"/content/[id]">) {
  return (
    <div className="mx-auto max-w-2xl">
      <Link
        href="/content"
        className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm text-fg-muted hover:text-fg"
      >
        <ArrowLeft className="size-4" aria-hidden /> Content calendar
      </Link>
      <Suspense fallback={<DetailSkeleton />}>
        <Content params={props.params} />
      </Suspense>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-start gap-3 py-3 sm:grid-cols-[9rem_minmax(0,1fr)]">
      <dt className="pt-0.5 text-sm text-fg-subtle">{label}</dt>
      <dd className="min-w-0 text-sm">{children}</dd>
    </div>
  );
}

function ExternalUrl({ href }: { href: string }) {
  let host = href;
  try {
    host = new URL(href).hostname.replace(/^www\./, "");
  } catch {
    // Stored URLs were validated on the way in; fall back to the raw text.
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex max-w-full items-center gap-1 font-medium text-accent-ink hover:underline"
    >
      <span className="truncate">{host}</span>
      <ExternalLink className="size-3.5 shrink-0" aria-hidden />
    </a>
  );
}

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const c = await getContentItem(viewer, id);
  if (!c) notFound();

  return (
    <article className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {!c.canEdit ? <StatusBadge status={CONTENT_STATUS_DEFS[c.status]} /> : null}
          <Chip tone="outline">{CONTENT_PLATFORM_LABELS[c.platform]}</Chip>
        </div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          {c.title}
        </h1>
        {c.canEdit ? <ContentActions id={c.id} title={c.title} status={c.status} /> : null}
      </header>

      <dl className="divide-y divide-border border-y border-border">
        <Row label="Goes live">
          {c.plannedFor ? (
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="size-4 text-fg-subtle" aria-hidden />
              {formatDateTime(c.plannedFor)}
            </span>
          ) : (
            <span className="text-fg-subtle">Not scheduled yet</span>
          )}
        </Row>
        <Row label="Owner">
          {c.owner ? <PersonChip person={c.owner} /> : <span className="text-fg-subtle">Nobody yet</span>}
        </Row>
        {c.collaborators.length ? (
          <Row label="With">
            <span className="flex flex-wrap gap-x-4 gap-y-2">
              {c.collaborators.map((p) => (
                <PersonChip key={p.id} person={p} />
              ))}
            </span>
          </Row>
        ) : null}
        {c.event ? (
          <Row label="Event">
            <Link
              href={`/events/${c.event.id}`}
              className="inline-flex items-center gap-1.5 font-medium hover:underline"
            >
              <PartyPopper className="size-4 text-fg-subtle" aria-hidden />
              {c.event.name}
            </Link>
          </Row>
        ) : null}
        {c.project ? (
          <Row label="Project">
            <Link
              href={`/projects/${c.project.slug}`}
              className="inline-flex items-center gap-1.5 font-medium hover:underline"
            >
              <FolderKanban className="size-4 text-fg-subtle" aria-hidden />
              {c.project.title}
            </Link>
          </Row>
        ) : null}
        {c.assetUrl ? (
          <Row label="Assets">
            <ExternalUrl href={c.assetUrl} />
          </Row>
        ) : null}
        {c.postUrl ? (
          <Row label="Live post">
            <ExternalUrl href={c.postUrl} />
          </Row>
        ) : null}
      </dl>

      <section>
        <h2 className="mb-2 text-base font-semibold">Brief</h2>
        {c.brief ? (
          <RichText text={c.brief} className="text-fg-muted" />
        ) : (
          <p className="text-sm text-fg-subtle">
            {c.canEdit ? "No brief yet. Edit to add the idea, a script, or a Drive link." : "No brief yet."}
          </p>
        )}
      </section>
    </article>
  );
}
