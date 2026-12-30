import { Bookmark, CircleX, Hourglass } from "lucide-react";
import Link from "next/link";
import { Chip } from "@/components/ui/chip";
import { StatusBadge, type StatusDef } from "@/components/ui/status";
import { formatDate } from "@/lib/dates";
import { hostname } from "@/lib/format";
import { RESOURCE_TYPE_LABELS, type ReviewStatus } from "@/lib/schemas/resources";
import { cn } from "@/lib/utils";
import { PROGRESS_DEFS } from "@/features/learning/status";
import type { ResourceCard as ResourceCardData } from "@/server/data/resources";

export const REVIEW_DEFS: Record<Exclude<ReviewStatus, "published">, StatusDef> = {
  pending_review: { label: "Waiting for review", tone: "warning", icon: Hourglass },
  declined: { label: "Declined", tone: "neutral", icon: CircleX },
};

/** A quiet monogram from the site's host: no third-party favicons, so no tracking pixels. */
export function SiteMark({ url, className }: { url: string; className?: string }) {
  const host = hostname(url);
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-sunken font-display text-base font-semibold text-fg-muted uppercase",
        className,
      )}
    >
      {host.charAt(0) || "?"}
    </span>
  );
}

/**
 * Library card (module 05, kept from the prototype): title, description, type, topic, submitter,
 * date added, and the viewer's own assignment status when it's assigned to them.
 */
export function ResourceCard({ r }: { r: ResourceCardData }) {
  return (
    <Link
      href={`/resources/${r.id}`}
      className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 transition-colors hover:border-border-strong"
    >
      <div className="flex items-start gap-3">
        <SiteMark url={r.url} />
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 leading-snug font-medium text-fg">{r.title}</p>
          <p className="mt-0.5 truncate text-sm text-fg-subtle">{r.siteName ?? hostname(r.url)}</p>
        </div>
        {r.bookmarked ? (
          <Bookmark className="mt-0.5 size-4 shrink-0 fill-accent text-accent" aria-label="Saved" />
        ) : null}
      </div>
      {r.description ? <p className="line-clamp-2 text-sm text-fg-muted">{r.description}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone="outline">{RESOURCE_TYPE_LABELS[r.type]}</Chip>
        <Chip>{r.topic}</Chip>
        {r.reviewStatus !== "published" ? <StatusBadge status={REVIEW_DEFS[r.reviewStatus]} /> : null}
        {r.myStatus ? <StatusBadge status={PROGRESS_DEFS[r.myStatus]} /> : null}
      </div>
      <p className="mt-auto text-xs text-fg-subtle">
        {r.submittedBy ? `Added by ${r.submittedBy.name}` : "Added"} · {formatDate(r.createdAt)}
      </p>
    </Link>
  );
}
