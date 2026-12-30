"use client";
import { Check, Lock } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { pluralise } from "@/lib/format";
import { cn } from "@/lib/utils";
import { castVote } from "@/server/actions/polls";
import type { PollDetail } from "@/server/data/polls";

/**
 * Voting and results. One tap votes (optimistic), and the result bars grow in when counts arrive.
 * Counts only exist in `poll.results` when the server decided this viewer may see them.
 */
export function PollBallot({ poll }: { poll: PollDetail }) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [choice, setChoice] = useOptimistic(poll.myChoice);
  const [pending, startTransition] = useTransition();
  const canVote = poll.canVote && !choice;

  function vote(optionId: string) {
    startTransition(async () => {
      setChoice(optionId);
      const res = await castVote({ pollId: poll.id, optionId });
      if (!res.ok) {
        if (res.error.code === "unauthenticated") router.push("/sign-in");
        else toast.error(res.error.message);
        return;
      }
      toast.success(
        res.data.resultsVisibility === "after_close"
          ? "Vote's in. Results drop when the poll closes."
          : "Vote's in.",
      );
    });
  }

  if (canVote) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-fg-muted">One vote per person. You can&apos;t change it afterwards.</p>
        <ul className="flex flex-col gap-2">
          {poll.options.map((o) => (
            <li key={o.id}>
              <button
                type="button"
                disabled={pending}
                onClick={() => vote(o.id)}
                className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-left text-base font-medium transition-[border-color,background-color,transform] duration-150 hover:border-accent hover:bg-accent-soft/40 active:scale-[0.99] disabled:opacity-60"
              >
                <span className="size-5 shrink-0 rounded-full border-2 border-border-strong" aria-hidden />
                {o.label}
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const results = poll.results;
  if (!results) {
    return (
      <div className="flex flex-col gap-3">
        <ul className="flex flex-col gap-2">
          {poll.options.map((o) => (
            <li
              key={o.id}
              className={cn(
                "flex min-h-14 items-center gap-3 rounded-xl border px-4 py-3 text-base",
                choice === o.id
                  ? "border-accent bg-accent-soft/50 font-medium"
                  : "border-border bg-surface text-fg-muted",
              )}
            >
              {choice === o.id ? (
                <Check className="size-5 shrink-0 text-accent-ink" aria-hidden />
              ) : (
                <span className="size-5 shrink-0" aria-hidden />
              )}
              <span className="min-w-0 flex-1">{o.label}</span>
              {choice === o.id ? <span className="text-sm text-accent-ink">Your vote</span> : null}
            </li>
          ))}
        </ul>
        <p className="flex items-center gap-2 text-sm text-fg-subtle">
          <Lock className="size-4 shrink-0" aria-hidden />
          {choice
            ? "Vote's in. Results drop when the poll closes."
            : poll.hiddenReason === "vote_first"
              ? poll.voteBlocked === "not_in_audience"
                ? `This poll is for ${poll.audienceLabel.toLowerCase()}. Results show once it closes.`
                : "Vote to see the results."
              : "Results drop when the poll closes."}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2" aria-label="Results">
        {results.options.map((r, i) => {
          const label = poll.options.find((o) => o.id === r.id)?.label ?? "";
          const leading = results.leadingIds.includes(r.id);
          const mine = choice === r.id;
          return (
            <li key={r.id} className="relative overflow-hidden rounded-xl border border-border bg-surface">
              <motion.span
                aria-hidden
                className={cn("absolute inset-y-0 left-0", leading ? "bg-accent-soft" : "bg-surface-sunken")}
                initial={reduce ? false : { width: 0 }}
                animate={{ width: `${r.percent}%` }}
                transition={{ duration: 0.5, delay: reduce ? 0 : i * 0.06, ease: [0.22, 1, 0.36, 1] }}
              />
              <span className="relative flex min-h-14 items-center gap-3 px-4 py-3">
                <span className={cn("min-w-0 flex-1 text-base", leading && "font-semibold")}>
                  {label}
                  {mine ? (
                    <span className="ml-2 inline-flex items-center gap-1 align-middle text-xs font-medium text-accent-ink">
                      <Check className="size-3.5" aria-hidden /> Your vote
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 text-right">
                  <span
                    className={cn(
                      "tabular block text-base",
                      leading ? "font-semibold text-fg" : "text-fg-muted",
                    )}
                  >
                    {r.percent}%
                  </span>
                  <span className="tabular block text-xs text-fg-subtle">{pluralise(r.count, "vote")}</span>
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="tabular text-sm text-fg-subtle">
        {pluralise(results.total, "vote")}
        {poll.participation ? ` · ${poll.participation.voted} of ${poll.participation.eligible} voted` : ""}
        {!poll.closed ? " · live" : ""}
      </p>
    </div>
  );
}
