import { EyeOff, Flag, Star } from "lucide-react";
import Link from "next/link";
import { DeadlineBadge } from "@/components/shared/deadline-badge";
import { Chip } from "@/components/ui/chip";
import { SectionHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status";
import { OPPORTUNITY_TYPE_LABELS } from "@/lib/schemas/opportunities";
import { cn } from "@/lib/utils";
import type { OpportunityListItem } from "@/server/data/opportunities";
import { applicationStatusDef, locationLine, TypeTile } from "./meta";

/** Card for the board: deadline countdown, type, org, and saves/applied counts (module 04 UX). */
export function OpportunityCard({ o, now }: { o: OpportunityListItem; now: Date }) {
  const counts = [
    o.saveCount ? `${o.saveCount} saved` : null,
    o.appliedCount ? `${o.appliedCount} applied` : null,
  ].filter(Boolean);
  return (
    <Link
      href={`/opportunities/${o.id}`}
      className={cn(
        "flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 transition-colors hover:border-border-strong",
        o.expired && "bg-surface/60",
      )}
    >
      <div className="flex items-start gap-3">
        <TypeTile type={o.type} />
        <div className="min-w-0 flex-1">
          <p className={cn("line-clamp-2 leading-snug font-medium text-fg", o.expired && "text-fg-muted")}>
            {o.title}
          </p>
          <p className="mt-0.5 truncate text-sm text-fg-subtle">
            {o.organisation} · {locationLine(o.locationKind, o.locationText)}
          </p>
        </div>
        {o.saved ? (
          <Star className="mt-0.5 size-4 shrink-0 fill-accent text-accent" aria-label="Saved" />
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <DeadlineBadge deadline={o.deadline} now={now} />
        <Chip tone="outline">{OPPORTUNITY_TYPE_LABELS[o.type]}</Chip>
        {o.myStatus ? <StatusBadge status={applicationStatusDef(o.myStatus, o.type)} /> : null}
        {o.hidden ? (
          <Chip tone="warning" icon={<EyeOff aria-hidden />}>
            Hidden
          </Chip>
        ) : null}
        {o.reportCount ? (
          <Chip tone="danger" icon={<Flag aria-hidden />}>
            {o.reportCount === 1 ? "1 report" : `${o.reportCount} reports`}
          </Chip>
        ) : null}
        {counts.length ? (
          <span className="tabular ml-auto text-xs text-fg-subtle">{counts.join(" · ")}</span>
        ) : null}
      </div>
    </Link>
  );
}

/** "Closing this week": a swipeable strip on phones, a row on desktop. */
export function ClosingStrip({ items, now }: { items: OpportunityListItem[]; now: Date }) {
  if (items.length === 0) return null;
  return (
    <section aria-label="Closing this week" className="mb-6">
      <SectionHeader title="Closing this week" count={items.length} />
      <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-4">
        {items.map((o) => (
          <Link
            key={o.id}
            href={`/opportunities/${o.id}`}
            className="flex w-64 shrink-0 snap-start flex-col gap-2 rounded-xl border border-border bg-surface p-4 transition-colors hover:border-border-strong sm:w-auto"
          >
            <span className="flex items-center justify-between gap-2">
              <DeadlineBadge deadline={o.deadline} now={now} />
              {o.saved ? <Star className="size-4 fill-accent text-accent" aria-label="Saved" /> : null}
            </span>
            <span className="line-clamp-2 text-sm leading-snug font-medium">{o.title}</span>
            <span className="truncate text-sm text-fg-subtle">{o.organisation}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
