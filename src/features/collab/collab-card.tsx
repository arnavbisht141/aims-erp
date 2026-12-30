import { Check, Clock, Heart, UsersRound } from "lucide-react";
import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import { Chip } from "@/components/ui/chip";
import { timeAgo } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { CollabCardData } from "@/server/data/collab";
import { COLLAB_KIND_ICONS, COLLAB_KIND_LABELS } from "./kinds";

/** Skill chips with the viewer's matches marked (check icon + accent, never colour alone). */
export function SkillChips({
  skills,
  matched,
  max = 6,
}: {
  skills: string[];
  matched: string[];
  max?: number;
}) {
  const hit = new Set(matched.map((s) => s.toLowerCase()));
  const shown = skills.slice(0, max);
  return (
    <span className="flex flex-wrap gap-1.5">
      {shown.map((s) => {
        const m = hit.has(s.toLowerCase());
        return (
          <span
            key={s}
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs",
              m ? "bg-accent-soft text-accent-ink" : "border border-border text-fg-muted",
            )}
          >
            {m ? <Check className="size-3" aria-label="You have this skill" /> : null}
            {s}
          </span>
        );
      })}
      {skills.length > shown.length ? (
        <span className="px-1 text-xs text-fg-subtle">+{skills.length - shown.length}</span>
      ) : null}
    </span>
  );
}

export function CollabCard({ post, now }: { post: CollabCardData; now: Date }) {
  const Icon = COLLAB_KIND_ICONS[post.kind];
  return (
    <Link
      href={`/collab/${post.id}`}
      className={cn(
        "group flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 transition-colors hover:border-border-strong",
        !post.isOpen && "bg-surface-sunken/60",
      )}
    >
      <div className="flex items-center justify-between gap-2 text-sm text-fg-subtle">
        <span className="inline-flex items-center gap-1.5">
          <Icon className="size-4" aria-hidden />
          {COLLAB_KIND_LABELS[post.kind]}
        </span>
        {!post.isOpen ? (
          <Chip tone="outline">{post.status === "closed" ? "Closed" : "Expired"}</Chip>
        ) : (
          <span className="tabular">{timeAgo(post.createdAt, now)}</span>
        )}
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="font-semibold text-balance group-hover:underline group-hover:underline-offset-2">
          {post.title}
        </h3>
        {post.body ? <p className="line-clamp-2 text-sm text-fg-muted">{post.body}</p> : null}
      </div>
      {post.skills.length ? <SkillChips skills={post.skills} matched={post.matchedSkills} /> : null}
      <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-sm text-fg-subtle">
        <span className="inline-flex min-w-0 items-center gap-2">
          <Avatar name={post.author.name} src={post.author.avatarUrl} size="xs" />
          <span className="truncate">{post.author.name}</span>
        </span>
        {post.commitment ? (
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3.5" aria-hidden />
            {post.commitment}
          </span>
        ) : null}
        {post.interestCount ? (
          <span className="tabular inline-flex items-center gap-1">
            <UsersRound className="size-3.5" aria-hidden />
            {post.interestCount} interested
          </span>
        ) : null}
        {post.viewerInterested ? (
          <Chip tone="accent" icon={<Heart aria-hidden />}>
            You’re in
          </Chip>
        ) : null}
      </div>
    </Link>
  );
}
