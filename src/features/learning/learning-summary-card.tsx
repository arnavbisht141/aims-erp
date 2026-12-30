import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Card, CardSection } from "@/components/ui/card";
import { ProgressRing } from "@/components/ui/progress-ring";
import { istDateString } from "@/lib/dates";
import type { getMyLearningSummary } from "@/server/data/learning";
import { dueLine } from "./status";

type Summary = Awaited<ReturnType<typeof getMyLearningSummary>>;

/**
 * "My learning" summary for Home or the private part of your own profile (module 08). Renders
 * nothing when nothing is assigned. Pass `now` from the server component that read the session.
 */
export function LearningSummaryCard({ summary, now }: { summary: Summary; now: Date }) {
  if (summary.total === 0) return null;
  const today = istDateString(now);
  return (
    <Card>
      <CardSection className="flex flex-col gap-4">
        <div className="flex items-center gap-4">
          <ProgressRing percent={summary.percent} size={56} />
          <div className="min-w-0 flex-1">
            <p className="tabular font-medium">
              {summary.completed} of {summary.total} done
            </p>
            <p className="text-sm text-fg-muted">
              {summary.next.length ? "Up next on your learning list" : "All done. Nice work."}
            </p>
          </div>
        </div>
        {summary.next.length ? (
          <ul className="flex flex-col gap-2">
            {summary.next.map((n) => (
              <li key={n.id} className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate">{n.title}</span>
                {n.dueDate ? (
                  <span className="shrink-0 text-xs text-fg-subtle">{dueLine(n.dueDate, today, false)}</span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        <Link
          href="/learning"
          className="inline-flex items-center gap-1 self-start text-sm font-medium text-accent-ink hover:underline"
        >
          Open my learning <ArrowRight className="size-4" aria-hidden />
        </Link>
      </CardSection>
    </Card>
  );
}
