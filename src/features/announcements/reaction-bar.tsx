"use client";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { toggleReaction } from "@/server/actions/announcements";
import type { ReactionEmoji, ReactionSummary } from "@/server/data/announcements";

/** A small fixed set of reactions, one per person per emoji, counts visible (docs/modules/09 §1). */
export function ReactionBar({
  announcementId,
  reactions,
}: {
  announcementId: string;
  reactions: ReactionSummary[];
}) {
  const router = useRouter();
  const [state, flip] = useOptimistic(reactions, (s, emoji: ReactionEmoji) =>
    s.map((r) =>
      r.emoji === emoji ? { ...r, mine: !r.mine, count: Math.max(0, r.count + (r.mine ? -1 : 1)) } : r,
    ),
  );
  const [, startTransition] = useTransition();

  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Reactions">
      {state.map((r) => (
        <button
          key={r.emoji}
          type="button"
          aria-pressed={r.mine}
          aria-label={`React with ${r.emoji}${r.count ? `, ${r.count} so far` : ""}`}
          onClick={() =>
            startTransition(async () => {
              flip(r.emoji);
              const res = await toggleReaction({ announcementId, emoji: r.emoji });
              if (!res.ok) {
                if (res.error.code === "unauthenticated") router.push("/sign-in");
                else toast.error(res.error.message);
              }
            })
          }
          className={cn(
            "inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full border px-3 text-base transition-[background-color,border-color,transform] duration-150 active:scale-95",
            r.mine ? "border-accent bg-accent-soft" : "border-border bg-surface hover:border-border-strong",
            !r.count && !r.mine && "opacity-70",
          )}
        >
          <span aria-hidden>{r.emoji}</span>
          {r.count ? (
            <span
              className={cn("tabular text-sm", r.mine ? "font-semibold text-accent-ink" : "text-fg-muted")}
            >
              {r.count}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
