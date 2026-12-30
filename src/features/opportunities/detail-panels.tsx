import { Flag, UsersRound } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { PersonChip } from "@/components/shared/person-chip";
import { AvatarStack } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardSection } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status";
import { formatWeekday, timeAgo } from "@/lib/dates";
import { pluralise } from "@/lib/format";
import { REPORT_LABELS } from "@/lib/schemas/opportunities";
import type { OpportunityDetail } from "@/server/data/opportunities";
import { applicationStatusDef, locationLine, yearsLine } from "./meta";

/**
 * Aggregates for everyone ("7 members applied, 2 selected 🎉"); people who shared their win by
 * name; the full list with outcomes only when the server sent it (opportunity.view_applications).
 */
export function ApplicantsCard({ o }: { o: OpportunityDetail }) {
  const { applied, selected } = o.stats;
  return (
    <Card>
      <CardSection className="flex flex-col gap-3">
        <h2 className="text-base font-semibold">Who applied</h2>
        <p className="text-sm text-fg-muted">
          {applied === 0
            ? "Nobody has marked this as applied yet."
            : `${pluralise(applied, "member")} applied${selected ? `, ${selected} selected 🎉` : ""}`}
        </p>
        {o.publicWins.length ? (
          <div className="flex items-center gap-3">
            <AvatarStack people={o.publicWins} />
            <p className="min-w-0 text-sm text-fg-muted">
              {o.publicWins
                .slice(0, 3)
                .map((p) => p.name.split(" ")[0])
                .join(", ")}
              {o.publicWins.length > 3 ? ` and ${o.publicWins.length - 3} more` : ""} shared their win
            </p>
          </div>
        ) : null}
        {o.applications ? (
          <div className="flex flex-col gap-2 border-t border-border pt-3">
            {o.applications.length ? (
              <ul className="flex flex-col gap-2">
                {o.applications.map((a) => (
                  <li key={a.member.id} className="flex min-h-9 items-center justify-between gap-2">
                    <PersonChip person={a.member} />
                    <StatusBadge status={applicationStatusDef(a.status, o.type)} />
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="text-xs text-fg-subtle">
              Names and outcomes are visible to council and honorable members only.
            </p>
          </div>
        ) : null}
      </CardSection>
    </Card>
  );
}

/** "Looking for team" (module 04): links to a prefilled collab post (module 03). */
export function TeamCard({ o }: { o: OpportunityDetail }) {
  const href = `/collab/new?opportunity=${o.id}&kind=hackathon_team&title=${encodeURIComponent(`Team for ${o.title}`)}`;
  return (
    <Card>
      <CardSection className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-sunken text-fg-muted">
            <UsersRound className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold">Need a team?</h2>
            <p className="text-sm text-fg-muted">
              {o.lookingForTeam === 0
                ? "Nobody's looking yet. Be the first."
                : `${pluralise(o.lookingForTeam, "member")} looking for a team`}
            </p>
          </div>
        </div>
        <Button asChild variant="secondary">
          <Link href={href}>Find teammates</Link>
        </Button>
      </CardSection>
    </Card>
  );
}

export function ReportsCard({ reports }: { reports: NonNullable<OpportunityDetail["reports"]> }) {
  if (reports.length === 0) return null;
  return (
    <Card className="border-danger/30">
      <CardSection className="flex flex-col gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <Flag className="size-4 text-danger" aria-hidden /> Reports
        </h2>
        <ul className="flex flex-col gap-1 text-sm text-fg-muted">
          {reports.map((r) => (
            <li key={r.reason} className="flex justify-between gap-2">
              <span>{REPORT_LABELS[r.reason] ?? r.reason}</span>
              <span className="tabular">{r.count}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-fg-subtle">Only moderators see reports.</p>
      </CardSection>
    </Card>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 py-3 sm:flex-row sm:gap-4">
      <dt className="w-36 shrink-0 text-sm text-fg-subtle">{label}</dt>
      <dd className="min-w-0 text-sm text-fg">{children}</dd>
    </div>
  );
}

export function OpportunityFacts({ o, now }: { o: OpportunityDetail; now: Date }) {
  return (
    <dl className="divide-y divide-border rounded-xl border border-border bg-surface px-4">
      <Row label="Deadline">
        {o.deadline ? `${formatWeekday(o.deadline)}, end of day` : "Rolling: apply any time"}
      </Row>
      <Row label="Who can apply">
        {yearsLine(o.eligibleYears)}
        {o.eligibilityText ? <span className="block text-fg-muted">{o.eligibilityText}</span> : null}
      </Row>
      <Row label="Where">{locationLine(o.locationKind, o.locationText)}</Row>
      {o.stipendText ? <Row label="Stipend or prize">{o.stipendText}</Row> : null}
      {o.tags.length ? (
        <Row label="Tags">
          <span className="flex flex-wrap gap-2">
            {o.tags.map((t) => (
              <Link
                key={t}
                href={`/opportunities?tag=${encodeURIComponent(t)}`}
                className="rounded-full border border-border px-2.5 py-0.5 text-xs text-fg-muted hover:border-border-strong hover:text-fg"
              >
                {t}
              </Link>
            ))}
          </span>
        </Row>
      ) : null}
      <Row label="Posted by">
        <span className="flex flex-wrap items-center gap-2">
          {o.postedBy ? (
            <PersonChip person={o.postedBy} />
          ) : (
            <span className="text-fg-muted">A former member</span>
          )}
          <span className="text-fg-subtle">· {timeAgo(o.createdAt, now)}</span>
        </span>
      </Row>
    </dl>
  );
}
