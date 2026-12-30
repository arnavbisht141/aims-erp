import { ExternalLink, MessageCircle, Pin, TriangleAlert, Trophy } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { RichText } from "@/components/shared/rich-text";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { timeAgo } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { AnnouncementItem } from "@/server/data/announcements";
import { ReactionBar } from "./reaction-bar";

const LONG = 600;

function preview(md: string): string {
  const flat = md
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  return flat.length > 280 ? `${flat.slice(0, 279).trimEnd()}…` : flat;
}

/**
 * One announcement in the feed or on its own page. Wins get a warmer card with a trophy: they're
 * the celebration posts (projects shipped, internships landed), not a different colour scheme.
 */
export function AnnouncementCard({
  a,
  now,
  detail = false,
}: {
  a: AnnouncementItem;
  now: Date;
  detail?: boolean;
}) {
  const isWin = a.kind === "win";
  const long = !detail && a.bodyMd.length > LONG;
  const Title = detail ? "h1" : "h2";
  return (
    <article
      className={cn(
        "overflow-hidden rounded-xl border",
        isWin ? "border-accent/40 bg-accent-soft/30" : "border-border bg-surface",
      )}
    >
      {a.coverUrl ? (
        <div className="relative aspect-[2/1] bg-surface-sunken">
          {/* Covers are arbitrary links (Drive, Instagram CDN), so they skip the optimiser's host allowlist. */}
          <Image
            src={a.coverUrl}
            alt=""
            fill
            unoptimized
            sizes="(min-width: 1024px) 720px, 100vw"
            className="object-cover"
          />
        </div>
      ) : null}
      <div className="flex flex-col gap-3 p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-fg-subtle">
          {a.author ? (
            <Link
              href={`/people/${a.author.id}`}
              className="inline-flex items-center gap-2 font-medium text-fg-muted hover:underline"
            >
              <Avatar name={a.author.name} src={a.author.avatarUrl} size="xs" />
              {a.author.name}
            </Link>
          ) : (
            <span className="font-medium text-fg-muted">AIMS</span>
          )}
          <span aria-hidden>·</span>
          <time dateTime={a.createdAt.toISOString()}>{timeAgo(a.createdAt, now)}</time>
          {a.edited ? <span>· edited</span> : null}
          {a.unread ? (
            <span className="inline-flex items-center gap-1 font-medium text-accent-ink">
              <span className="size-2 rounded-full bg-accent" aria-hidden />
              New
            </span>
          ) : null}
        </div>

        {isWin || a.pinned || a.important || !a.isEveryone ? (
          <div className="flex flex-wrap gap-2">
            {isWin ? (
              <Chip tone="accent" icon={<Trophy aria-hidden />}>
                Win
              </Chip>
            ) : null}
            {a.pinned ? (
              <Chip tone="neutral" icon={<Pin aria-hidden />}>
                Pinned
              </Chip>
            ) : null}
            {a.important ? (
              <Chip tone="warning" icon={<TriangleAlert aria-hidden />}>
                Important
              </Chip>
            ) : null}
            {!a.isEveryone ? <Chip tone="outline">For {a.audienceLabel}</Chip> : null}
          </div>
        ) : null}

        <Title
          className={cn(
            "font-display font-semibold tracking-tight text-balance",
            detail ? "text-2xl sm:text-3xl" : "text-lg",
          )}
        >
          {detail ? (
            a.title
          ) : (
            <Link href={`/announcements/${a.id}`} className="hover:underline">
              {a.title}
            </Link>
          )}
        </Title>

        {long ? (
          <p className="leading-relaxed text-pretty text-fg-muted">
            {preview(a.bodyMd)}{" "}
            <Link href={`/announcements/${a.id}`} className="font-medium text-accent-ink hover:underline">
              Read more
            </Link>
          </p>
        ) : (
          <RichText text={a.bodyMd} className={detail ? "text-base" : "text-fg-muted"} />
        )}

        {a.ctaLabel && a.ctaUrl ? (
          <Button asChild variant={isWin ? "primary" : "secondary"} className="self-start">
            <a href={a.ctaUrl} target="_blank" rel="noreferrer">
              {a.ctaLabel} <ExternalLink />
            </a>
          </Button>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <ReactionBar announcementId={a.id} reactions={a.reactions} />
          {!detail ? (
            <Link
              href={`/announcements/${a.id}#comments`}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm text-fg-muted hover:bg-surface-sunken hover:text-fg"
            >
              <MessageCircle className="size-4" aria-hidden />
              <span className="tabular">{a.commentCount ? a.commentCount : "Comment"}</span>
              {a.commentCount ? <span className="sr-only">comments</span> : null}
            </Link>
          ) : null}
        </div>
      </div>
    </article>
  );
}
