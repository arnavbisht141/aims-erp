import { ArrowRight, Crown, GraduationCap, UsersRound } from "lucide-react";
import Link from "next/link";
import { AvatarStack } from "@/components/ui/avatar";
import { Chip } from "@/components/ui/chip";
import { StatusBadge } from "@/components/ui/status";
import { LOCALE, TIME_ZONE } from "@/lib/dates";
import { pluralise } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ProjectCardData } from "@/server/data/projects";
import { ProjectCover } from "./cover";
import { PROJECT_KIND_LABELS } from "./logic";
import { PROJECT_STATUS } from "./status";

const monthYear = new Intl.DateTimeFormat(LOCALE, { month: "short", year: "numeric", timeZone: TIME_ZONE });

function MyRoleChip({ role }: { role: ProjectCardData["myRole"] }) {
  if (!role) return null;
  if (role === "lead")
    return (
      <Chip tone="accent" icon={<Crown aria-hidden />}>
        You lead
      </Chip>
    );
  if (role === "mentor")
    return (
      <Chip tone="outline" icon={<GraduationCap aria-hidden />}>
        Mentoring
      </Chip>
    );
  return <Chip tone="outline">On the team</Chip>;
}

/** Compact, thumb-friendly row on phones; a card in a two-column grid on wider screens. */
export function ProjectCard({ p, showStatus }: { p: ProjectCardData; showStatus?: boolean }) {
  const openSlots = p.openRoles.reduce((n, r) => n + r.slots, 0);
  return (
    <Link
      href={`/projects/${p.slug}`}
      className="group flex gap-4 rounded-xl border border-border bg-surface p-3 transition-colors hover:border-border-strong sm:p-4"
    >
      <ProjectCover
        slug={p.slug}
        coverUrl={p.coverUrl}
        title={p.title}
        className="size-16 shrink-0 rounded-lg sm:size-20"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-1 font-semibold text-fg group-hover:underline group-hover:underline-offset-2">
            {p.title}
          </h3>
          {showStatus || p.status !== "active" ? (
            <StatusBadge status={PROJECT_STATUS[p.status]} className="shrink-0" />
          ) : null}
        </div>
        <p className="line-clamp-2 text-sm text-fg-muted">{p.tagline}</p>
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-sm text-fg-subtle">
          {p.team.length ? <AvatarStack people={p.team} size="xs" max={4} /> : null}
          {openSlots > 0 ? (
            <span className="tabular font-medium text-accent-ink">{pluralise(openSlots, "open spot")}</span>
          ) : (
            <span className="tabular">{pluralise(p.team.length, "person", "people")}</span>
          )}
          <span aria-hidden>·</span>
          <span>{PROJECT_KIND_LABELS[p.kind]}</span>
          <MyRoleChip role={p.myRole} />
        </div>
      </div>
    </Link>
  );
}

/** Showcase gallery card: the screenshot-worthy one (docs/08 §1.4). No contact data, ever. */
export function ShowcaseCard({ p }: { p: ProjectCardData }) {
  const builders = p.team.filter((m) => m.role !== "mentor");
  return (
    <Link
      href={`/projects/${p.slug}`}
      className="group flex flex-col overflow-hidden rounded-xl border border-border bg-surface transition-colors hover:border-border-strong"
    >
      <div className="overflow-hidden">
        <ProjectCover
          slug={p.slug}
          coverUrl={p.coverUrl}
          title={p.title}
          className="aspect-[16/9] w-full transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        />
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="font-display text-lg leading-snug font-semibold tracking-tight text-balance">
          {p.title}
        </h3>
        <p className="line-clamp-2 text-sm text-fg-muted">{p.tagline}</p>
        {p.tags.length ? (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {p.tags.slice(0, 4).map((t) => (
              <span key={t} className="rounded-full bg-surface-sunken px-2 py-0.5 text-xs text-fg-muted">
                {t}
              </span>
            ))}
          </div>
        ) : null}
        <div className="mt-auto flex items-center justify-between gap-3 pt-3">
          <span className="flex min-w-0 items-center gap-2">
            <AvatarStack people={builders} size="xs" max={5} />
            <span className="truncate text-xs text-fg-subtle">
              {builders.length === 1 ? builders[0]?.name : `${builders.length} builders`}
            </span>
          </span>
          {p.completedAt ? (
            <span className="tabular shrink-0 text-xs text-fg-subtle">
              Shipped {monthYear.format(p.completedAt)}
            </span>
          ) : null}
        </div>
      </div>
    </Link>
  );
}

/** The "Open roles" tab: each project with its roles, one tap from asking to join. */
export function OpenRolesGroup({ p }: { p: ProjectCardData }) {
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-surface">
      <Link
        href={`/projects/${p.slug}`}
        className="flex items-center gap-3 border-b border-border p-3 transition-colors hover:bg-surface-sunken sm:p-4"
      >
        <ProjectCover
          slug={p.slug}
          coverUrl={p.coverUrl}
          title={p.title}
          className="size-11 shrink-0 rounded-lg"
        />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-semibold">{p.title}</span>
          <span className="truncate text-sm text-fg-subtle">{p.tagline}</span>
        </span>
        <span className="hidden items-center gap-1 text-sm text-fg-subtle sm:flex">
          <UsersRound className="size-4" aria-hidden />
          <span className="tabular">{p.team.length}</span>
        </span>
      </Link>
      <ul className="divide-y divide-border">
        {p.openRoles.map((r) => (
          <li key={r.id}>
            <Link
              href={`/projects/${p.slug}?join=${r.id}#roles`}
              className="flex min-h-14 items-center gap-3 px-3 py-3 transition-colors hover:bg-surface-sunken sm:px-4"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span className="flex items-baseline gap-2">
                  <span className="font-medium">{r.title}</span>
                  <span className="tabular text-sm text-fg-subtle">{pluralise(r.slots, "spot")}</span>
                </span>
                {r.skills.length ? (
                  <span className="flex flex-wrap gap-1.5">
                    {r.skills.map((s) => (
                      <span
                        key={s}
                        className="rounded-full border border-border px-2 py-0.5 text-xs text-fg-muted"
                      >
                        {s}
                      </span>
                    ))}
                  </span>
                ) : null}
              </span>
              <span className={cn("flex shrink-0 items-center gap-1 text-sm font-medium text-accent-ink")}>
                Ask to join <ArrowRight className="size-4" aria-hidden />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
