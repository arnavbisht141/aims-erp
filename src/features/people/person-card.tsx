import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import { TierChip } from "@/components/shared/tier-chip";
import { yearLabel } from "@/lib/tiers";
import type { PersonCard as PersonCardData } from "@/server/data/people";

export function PersonRow({ p }: { p: PersonCardData }) {
  return (
    <Link
      href={`/people/${p.id}`}
      className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-sunken"
    >
      <Avatar name={p.name} src={p.avatarUrl} honorable={p.tier === "honorable"} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-center gap-2">
          <span className="truncate text-sm font-medium">{p.name}</span>
          {p.openToCollab ? (
            <span className="size-2 shrink-0 rounded-full bg-success" aria-label="Open to collaborate" />
          ) : null}
        </span>
        <span className="truncate text-sm text-fg-subtle">
          {p.skills.slice(0, 3).join(" · ") || yearLabel(p.yearOfStudy)}
        </span>
      </span>
      <TierChip tier={p.tier} title={p.title} />
    </Link>
  );
}

export function PersonTile({ p }: { p: PersonCardData }) {
  return (
    <Link
      href={`/people/${p.id}`}
      className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 transition-colors hover:border-border-strong"
    >
      <div className="flex items-start justify-between gap-2">
        <Avatar name={p.name} src={p.avatarUrl} size="lg" honorable={p.tier === "honorable"} />
        <TierChip tier={p.tier} title={p.title} />
      </div>
      <div className="min-w-0">
        <p className="truncate font-medium">{p.name}</p>
        <p className="text-sm text-fg-subtle">
          {yearLabel(p.yearOfStudy)}
          {p.openToCollab ? " · open to collab" : ""}
        </p>
      </div>
      {p.skills.length ? (
        <div className="flex flex-wrap gap-1">
          {p.skills.slice(0, 3).map((s) => (
            <span key={s} className="rounded-full bg-surface-sunken px-2 py-0.5 text-xs text-fg-muted">
              {s}
            </span>
          ))}
        </div>
      ) : null}
    </Link>
  );
}
