import {
  ChevronLeft,
  Clock,
  Crown,
  ExternalLink,
  Globe,
  GraduationCap,
  Hourglass,
  Pencil,
  Trophy,
  UserPlus,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RichText } from "@/components/shared/rich-text";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { SectionHeader } from "@/components/ui/page-header";
import { ListSkeleton, Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status";
import { Comments } from "@/features/comments/comments";
import { ProjectCover } from "@/features/projects/cover";
import { JoinRequestList } from "@/features/projects/join-requests";
import {
  PROJECT_KIND_LABELS,
  PROJECT_LINK_LABELS,
  quietFor,
  type ProjectLinkKind,
} from "@/features/projects/logic";
import { ManageMenu } from "@/features/projects/manage-menu";
import { MilestoneList } from "@/features/projects/milestones";
import { ProposalReview } from "@/features/projects/proposal-review";
import { RolesPanel } from "@/features/projects/roles-panel";
import { PROJECT_STATUS } from "@/features/projects/status";
import { LeaveProjectButton, MentorButton, TeamMemberMenu } from "@/features/projects/team-actions";
import { DeleteUpdateButton, UpdateComposer } from "@/features/projects/updates";
import { formatDate, formatShortDate, istDateString, timeAgo } from "@/lib/dates";
import { hostname } from "@/lib/format";
import { str, type SP } from "@/lib/search-params";
import { requireViewer } from "@/server/authz/viewer";
import { listPopularLabels } from "@/server/data/people";
import { getProject, type ProjectDetail } from "@/server/data/projects";

export const metadata: Metadata = { title: "Project" };

export default function ProjectPage(props: PageProps<"/projects/[slug]">) {
  return (
    <Suspense fallback={<ProjectSkeleton />}>
      <ProjectContent params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function ProjectContent({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<SP>;
}) {
  const viewer = await requireViewer();
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const p = await getProject(viewer, decodeURIComponent(slug));
  if (!p) notFound();
  const now = new Date();
  const skillSuggestions = p.viewer.canManage ? await listPopularLabels(viewer, "skills", 30) : [];
  const v = p.viewer;
  const openRoles = p.roles.filter((r) => r.status === "open" && r.slots > 0);
  const live = p.status === "active" || p.status === "paused";

  return (
    <article className="flex flex-col gap-6">
      <Link
        href="/projects"
        className="-mt-2 inline-flex min-h-11 items-center gap-1 self-start text-sm text-fg-subtle hover:text-fg"
      >
        <ChevronLeft className="size-4" aria-hidden /> Projects
      </Link>

      <header className="flex flex-col gap-5">
        <ProjectCover
          slug={p.slug}
          coverUrl={p.coverUrl}
          title={p.title}
          className="aspect-[2/1] w-full rounded-xl sm:aspect-[3/1]"
        />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <StatusBadge status={PROJECT_STATUS[p.status]} />
              <Chip tone="outline">{PROJECT_KIND_LABELS[p.kind]}</Chip>
              {p.isPublic ? (
                <Chip tone="outline" icon={<Globe aria-hidden />}>
                  OK to show publicly
                </Chip>
              ) : null}
            </div>
            <h1 className="font-display text-2xl leading-tight font-bold tracking-tight text-balance sm:text-3xl">
              {p.title}
            </h1>
            <p className="mt-2 max-w-prose text-lg text-pretty text-fg-muted">{p.tagline}</p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {v.canRequestJoin && openRoles.length && !p.myRequest ? (
              <Button asChild className="flex-1 sm:flex-none">
                <a href="#roles">
                  <UserPlus /> Join the team
                </a>
              </Button>
            ) : null}
            {p.status === "proposed" && p.proposer?.id === viewer.memberId && !v.canManage ? (
              <Button asChild variant="secondary">
                <Link href={`/projects/${p.slug}/edit`}>
                  <Pencil /> Edit proposal
                </Link>
              </Button>
            ) : null}
            {(v.canManage && p.status !== "proposed" && p.status !== "rejected") || v.canPublishPublic ? (
              <ManageMenu
                canManage={v.canManage}
                canPublishPublic={v.canPublishPublic}
                project={{
                  id: p.id,
                  slug: p.slug,
                  title: p.title,
                  status: p.status,
                  coverUrl: p.coverUrl,
                  isPublic: p.isPublic,
                  links: p.links.map((l) => ({ kind: l.kind, url: l.url, label: l.label ?? "" })),
                }}
              />
            ) : null}
          </div>
        </div>
        {p.tags.length ? (
          <ul className="flex flex-wrap gap-2" aria-label="Tags">
            {p.tags.map((t) => (
              <li key={t}>
                <Link
                  href={`/projects?tag=${encodeURIComponent(t)}`}
                  className="inline-flex h-8 items-center rounded-full border border-border bg-surface px-3 text-sm text-fg-muted hover:border-border-strong hover:text-fg"
                >
                  {t}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </header>

      <Banners p={p} viewerId={viewer.memberId} now={now} />

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-[auto_1fr]">
        <div className="flex min-w-0 flex-col gap-8 lg:col-start-1 lg:row-start-1">
          {p.status === "completed" && p.showcaseSummary ? <Shipped p={p} /> : null}
          <section>
            <SectionHeader title="About" />
            {p.descriptionMd.trim() ? (
              <RichText text={p.descriptionMd} className="max-w-prose text-fg" />
            ) : (
              <p className="text-sm text-fg-subtle">
                {v.canManage
                  ? "No pitch yet. Add one so people know what they'd be joining."
                  : "No pitch yet."}
              </p>
            )}
          </section>
        </div>

        <aside className="flex min-w-0 flex-col gap-8 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          {v.canManage && p.joinRequests.length ? (
            <section id="requests" className="scroll-mt-20">
              <SectionHeader title="Join requests" count={p.joinRequests.length} />
              <JoinRequestList
                requests={p.joinRequests.map((r) => ({
                  id: r.id,
                  member: r.member,
                  roleTitle: r.roleTitle,
                  message: r.message,
                  ago: timeAgo(r.createdAt, now),
                }))}
              />
            </section>
          ) : null}

          {p.roles.length || (v.canManage && live) ? (
            <section id="roles" className="scroll-mt-20">
              <SectionHeader title="Open roles" count={openRoles.length || undefined} />
              <RolesPanel
                projectId={p.id}
                roles={p.roles}
                myRequest={p.myRequest}
                canRequestJoin={v.canRequestJoin}
                canManage={v.canManage && live}
                autoOpenRoleId={str(sp, "join") ?? null}
                skillSuggestions={skillSuggestions}
                mySkills={v.skills}
              />
            </section>
          ) : null}

          <section>
            <SectionHeader title="Team" count={p.team.length} />
            <TeamList p={p} viewerId={viewer.memberId} />
            <div className="mt-3 flex flex-col gap-2">
              {v.canMentor ? <MentorButton projectId={p.id} /> : null}
              {v.myRole && live ? (
                <LeaveProjectButton
                  projectId={p.id}
                  blockedReason={
                    v.mustHandOverToLeave
                      ? p.team.length > 1
                        ? "You're the only lead. Hand over lead first."
                        : "You're the only one here. Archive it instead."
                      : null
                  }
                />
              ) : null}
            </div>
          </section>

          {p.milestones.length || (v.canPostUpdate && live) ? (
            <section>
              <SectionHeader
                title="Milestones"
                count={p.milestones.length ? p.milestones.filter((m) => m.doneAt).length : undefined}
              />
              <MilestoneList
                projectId={p.id}
                canEdit={v.canPostUpdate && live}
                canDelete={v.canManage}
                milestones={p.milestones.map((m) => ({
                  id: m.id,
                  title: m.title,
                  done: !!m.doneAt,
                  dueLabel: m.dueDate
                    ? `Due ${formatShortDate(new Date(`${m.dueDate}T00:00:00+05:30`))}`
                    : null,
                  overdue: !!m.dueDate && m.dueDate < istDateString(now),
                }))}
              />
            </section>
          ) : null}

          {p.links.length ? (
            <section>
              <SectionHeader title="Links" />
              <Card className="divide-y divide-border">
                {p.links.map((l) => (
                  <a
                    key={l.id}
                    href={l.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex min-h-12 items-center gap-3 px-4 py-2 text-sm hover:bg-surface-sunken"
                  >
                    <span className="font-medium">
                      {l.label || PROJECT_LINK_LABELS[l.kind as ProjectLinkKind]}
                    </span>
                    <span className="ml-auto truncate text-fg-subtle">{hostname(l.url)}</span>
                    <ExternalLink className="size-4 shrink-0 text-fg-subtle" aria-hidden />
                  </a>
                ))}
              </Card>
            </section>
          ) : null}

          <Meta p={p} />
        </aside>

        <div className="flex min-w-0 flex-col gap-8 lg:col-start-1 lg:row-start-2">
          <section>
            <SectionHeader title="Updates" count={p.updates.length || undefined} />
            <div className="flex flex-col gap-4">
              {v.canPostUpdate ? <UpdateComposer projectId={p.id} stale={p.stale} /> : null}
              {p.updates.length ? (
                <ol className="flex flex-col gap-4">
                  {p.updates.map((u) => (
                    <li key={u.id} className="flex gap-3">
                      <Avatar name={u.author?.name ?? "Former member"} src={u.author?.avatarUrl} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm">
                            {u.author ? (
                              <Link href={`/people/${u.author.id}`} className="font-medium hover:underline">
                                {u.author.name}
                              </Link>
                            ) : (
                              <span className="font-medium">Former member</span>
                            )}
                            <span className="text-fg-subtle"> · {timeAgo(u.createdAt, now)}</span>
                          </p>
                          {u.canDelete ? <DeleteUpdateButton updateId={u.id} /> : null}
                        </div>
                        <RichText text={u.bodyMd} className="mt-1 text-sm" />
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-fg-subtle">No updates yet.</p>
              )}
            </div>
          </section>
          {p.status !== "proposed" && p.status !== "rejected" ? (
            <section aria-label="Comments">
              <Suspense fallback={<ListSkeleton rows={2} />}>
                <Comments viewer={viewer} parentType="project" parentId={p.id} />
              </Suspense>
            </section>
          ) : null}
        </div>
      </div>
    </article>
  );
}

function Banners({ p, viewerId, now }: { p: ProjectDetail; viewerId: string; now: Date }) {
  if (p.status === "proposed") {
    const isProposer = p.proposer?.id === viewerId;
    return (
      <Card className="flex flex-col gap-4 border-warning/40 bg-warning-soft/50 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-3">
          <Hourglass className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
          <div>
            <p className="font-medium">
              {isProposer ? "Your proposal is with the council" : "Waiting for council review"}
            </p>
            <p className="text-sm text-fg-muted">
              {isProposer
                ? "You'll get a notification when it's decided. You can still polish it."
                : `Proposed${p.proposer ? ` by ${p.proposer.name}` : ""} ${timeAgo(p.createdAt, now)}.`}
            </p>
          </div>
        </div>
        {p.viewer.canApprove ? (
          <ProposalReview projectId={p.id} proposerName={p.proposer?.name ?? null} />
        ) : null}
      </Card>
    );
  }
  if (p.status === "rejected") {
    return (
      <Card className="flex gap-3 border-danger/30 bg-danger-soft/50 p-4">
        <Hourglass className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
        <div>
          <p className="font-medium">Not approved this time</p>
          {p.rejectionReason ? <p className="mt-1 text-sm text-pretty">“{p.rejectionReason}”</p> : null}
          <p className="mt-1 text-sm text-fg-muted">
            Rework the idea and propose it again whenever you’re ready.
          </p>
        </div>
      </Card>
    );
  }
  if (p.stale) {
    return (
      <p className="flex items-center gap-2 text-sm text-fg-subtle">
        <Clock className="size-4 shrink-0" aria-hidden />
        Last update {quietFor(p.lastActivityAt, now)} ago.
        {p.viewer.canPostUpdate ? " Post one so people know it's still alive." : null}
      </p>
    );
  }
  return null;
}

function Shipped({ p }: { p: ProjectDetail }) {
  return (
    <section className="rounded-xl border border-accent/30 bg-accent-soft/50 p-4 sm:p-6">
      <p className="mb-2 text-sm font-medium text-accent-ink">
        {p.completedAt ? `Shipped ${formatDate(p.completedAt)}` : "Shipped"}
      </p>
      <p className="font-display text-xl leading-snug font-semibold text-pretty">{p.showcaseSummary}</p>
      {p.outcome ? (
        <p className="mt-3 flex items-start gap-2 text-sm text-fg-muted">
          <Trophy className="mt-0.5 size-4 shrink-0 text-accent-ink" aria-hidden />
          {p.outcome}
        </p>
      ) : null}
    </section>
  );
}

function TeamList({ p, viewerId }: { p: ProjectDetail; viewerId: string }) {
  const viewerIsLead = p.viewer.myRole === "lead";
  const leads = p.team.filter((m) => m.role === "lead").length;
  const live = p.status === "active" || p.status === "paused";
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
      {p.team.map((m) => (
        <li key={m.id} className="flex min-h-14 items-center gap-3 px-3 py-2">
          <Avatar name={m.name} src={m.avatarUrl} size="sm" honorable={m.honorable} />
          <Link href={`/people/${m.id}`} className="flex min-w-0 flex-1 flex-col hover:underline">
            <span className="truncate text-sm font-medium">
              {m.name}
              {m.id === viewerId ? <span className="font-normal text-fg-subtle"> (you)</span> : null}
            </span>
            {m.roleTitle ? <span className="truncate text-xs text-fg-subtle">{m.roleTitle}</span> : null}
          </Link>
          {m.role === "lead" ? (
            <Chip tone="accent" icon={<Crown aria-hidden />}>
              Lead
            </Chip>
          ) : m.role === "mentor" ? (
            <Chip tone="outline" icon={<GraduationCap aria-hidden />}>
              Mentor
            </Chip>
          ) : null}
          {p.viewer.canManage && live && m.role === "member" ? (
            <TeamMemberMenu
              projectId={p.id}
              memberId={m.id}
              name={m.name}
              viewerIsLead={viewerIsLead}
              canAddCoLead={leads < 2}
            />
          ) : null}
        </li>
      ))}
      {p.team.length === 0 ? (
        <li className="px-3 py-4 text-sm text-fg-subtle">No one on the team yet.</li>
      ) : null}
    </ul>
  );
}

function Meta({ p }: { p: ProjectDetail }) {
  const rows = [
    p.proposer ? { label: "Proposed by", value: p.proposer.name, href: `/people/${p.proposer.id}` } : null,
    p.startedAt ? { label: "Started", value: formatDate(p.startedAt) } : null,
    p.completedAt ? { label: "Shipped", value: formatDate(p.completedAt) } : null,
  ].filter((r): r is { label: string; value: string; href?: string } => !!r);
  if (!rows.length) return null;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
      {rows.map((r) => (
        <div key={r.label} className="contents">
          <dt className="text-fg-subtle">{r.label}</dt>
          <dd className="truncate text-right">
            {r.href ? (
              <Link href={r.href} className="hover:underline">
                {r.value}
              </Link>
            ) : (
              r.value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ProjectSkeleton() {
  return (
    <div className="flex flex-col gap-5" role="status" aria-label="Loading">
      <Skeleton className="h-5 w-24" />
      <Skeleton className="aspect-[2/1] w-full rounded-xl sm:aspect-[3/1]" />
      <Skeleton className="h-8 w-2/3" />
      <Skeleton className="h-5 w-1/2" />
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </div>
    </div>
  );
}
