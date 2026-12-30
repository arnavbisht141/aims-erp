import { ChevronLeft, Clock, Mail, MessageCircle, Rocket, Trophy, UsersRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RichText } from "@/components/shared/rich-text";
import { Avatar } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { SkillChips } from "@/features/collab/collab-card";
import { COLLAB_KIND_ICONS, COLLAB_KIND_LABELS } from "@/features/collab/kinds";
import { AuthorActions, InterestButton } from "@/features/collab/post-actions";
import { relativeDays, timeAgo } from "@/lib/dates";
import { firstName } from "@/lib/format";
import { yearLabel } from "@/lib/tiers";
import { can } from "@/server/authz/access";
import { requireViewer } from "@/server/authz/viewer";
import { getCollabPost, getPeopleWhoMightFit } from "@/server/data/collab";

export const metadata: Metadata = { title: "Collab post" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function CollabPostPage(props: PageProps<"/collab/[id]">) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <PostContent params={props.params} />
    </Suspense>
  );
}

async function PostContent({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const post = await getCollabPost(viewer, id);
  if (!post) notFound();
  const now = new Date();
  const fits = post.canEdit ? await getPeopleWhoMightFit(viewer, post.id, 8) : [];
  const interestedIds = new Set(post.interested.map((p) => p.id));
  const Icon = COLLAB_KIND_ICONS[post.kind];
  const daysLeft = (post.expiresAt.getTime() - now.getTime()) / 86_400_000;

  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-6">
      <Link
        href="/collab"
        className="-mt-2 inline-flex min-h-11 items-center gap-1 self-start text-sm text-fg-subtle hover:text-fg"
      >
        <ChevronLeft className="size-4" aria-hidden /> Collab board
      </Link>

      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2 text-sm text-fg-subtle">
          <span className="inline-flex items-center gap-1.5 font-medium text-fg-muted">
            <Icon className="size-4" aria-hidden />
            {COLLAB_KIND_LABELS[post.kind]}
          </span>
          <span aria-hidden>·</span>
          <span>{timeAgo(post.createdAt, now)}</span>
          {post.isOpen ? (
            daysLeft <= 7 ? (
              <Chip tone="warning">Expires {relativeDays(post.expiresAt, now)}</Chip>
            ) : null
          ) : (
            <Chip tone="outline">{post.status === "closed" ? "Closed" : "Expired"}</Chip>
          )}
        </div>
        <h1 className="font-display text-2xl leading-tight font-bold tracking-tight text-balance sm:text-3xl">
          {post.title}
        </h1>
        <Link
          href={`/people/${post.author.id}`}
          className="inline-flex items-center gap-2 self-start text-sm hover:underline"
        >
          <Avatar name={post.author.name} src={post.author.avatarUrl} size="sm" />
          <span className="font-medium">{post.author.name}</span>
        </Link>
      </header>

      {post.body ? <RichText text={post.body} className="max-w-prose" /> : null}

      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {post.skills.length ? (
          <div className="flex flex-col gap-2">
            <dt className="text-sm text-fg-subtle">Skills wanted</dt>
            <dd>
              <SkillChips skills={post.skills} matched={post.matchedSkills} max={12} />
            </dd>
          </div>
        ) : null}
        {post.commitment ? (
          <div className="flex flex-col gap-2">
            <dt className="text-sm text-fg-subtle">Commitment</dt>
            <dd className="inline-flex items-center gap-1.5 text-sm">
              <Clock className="size-4 text-fg-subtle" aria-hidden />
              {post.commitment}
            </dd>
          </div>
        ) : null}
        {post.project ? (
          <div className="flex flex-col gap-2">
            <dt className="text-sm text-fg-subtle">Project</dt>
            <dd>
              <Link
                href={`/projects/${post.project.slug}`}
                className="inline-flex items-center gap-1.5 text-sm font-medium hover:underline"
              >
                <Rocket className="size-4 text-fg-subtle" aria-hidden />
                {post.project.title}
              </Link>
            </dd>
          </div>
        ) : null}
        {post.opportunity ? (
          <div className="flex flex-col gap-2">
            <dt className="text-sm text-fg-subtle">For</dt>
            <dd>
              <Link
                href={`/opportunities/${post.opportunity.id}`}
                className="inline-flex items-center gap-1.5 text-sm font-medium hover:underline"
              >
                <Trophy className="size-4 text-fg-subtle" aria-hidden />
                {post.opportunity.title}
              </Link>
            </dd>
          </div>
        ) : null}
      </dl>

      {post.isAuthor || post.canEdit ? (
        <AuthorActions
          postId={post.id}
          isOpen={post.isOpen}
          closed={post.status === "closed"}
          expiringSoon={post.isOpen && daysLeft <= 7}
          canPropose={post.isAuthor && can(viewer, "project.propose") && !post.project}
        />
      ) : post.isOpen ? (
        <Card className="p-4">
          <InterestButton
            postId={post.id}
            interested={post.viewerInterested}
            note={post.viewerNote}
            authorFirstName={firstName(post.author.name)}
          />
        </Card>
      ) : (
        <p className="text-sm text-fg-subtle">This post isn’t taking new interest any more.</p>
      )}

      {post.canEdit ? (
        <>
          <section>
            <SectionHeader title="Interested" count={post.interested.length} />
            {post.interested.length ? (
              <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
                {post.interested.map((p) => (
                  <li key={p.id} className="flex flex-col gap-2 p-3 sm:p-4">
                    <div className="flex items-center gap-3">
                      <Avatar name={p.name} src={p.avatarUrl} size="md" />
                      <div className="min-w-0 flex-1">
                        <Link href={`/people/${p.id}`} className="truncate font-medium hover:underline">
                          {p.name}
                        </Link>
                        <p className="truncate text-sm text-fg-subtle">
                          {p.skills.slice(0, 4).join(" · ") || timeAgo(p.createdAt, now)}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        {p.email ? (
                          <a
                            href={`mailto:${p.email}?subject=${encodeURIComponent(post.title)}`}
                            aria-label={`Email ${p.name}`}
                            className="flex size-11 items-center justify-center rounded-lg text-fg-muted hover:bg-surface-sunken hover:text-fg"
                          >
                            <Mail className="size-5" />
                          </a>
                        ) : null}
                        {p.phone ? (
                          <a
                            href={`https://wa.me/${p.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Hey ${firstName(p.name)}! Saw you're interested in “${post.title}” on the AIMS collab board.`)}`}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`WhatsApp ${p.name}`}
                            className="flex size-11 items-center justify-center rounded-lg text-fg-muted hover:bg-surface-sunken hover:text-fg"
                          >
                            <MessageCircle className="size-5" />
                          </a>
                        ) : null}
                      </div>
                    </div>
                    {p.note ? (
                      <p className="rounded-lg bg-surface-sunken px-3 py-2 text-sm text-pretty">“{p.note}”</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                icon={UsersRound}
                title="No one yet"
                body="Share the link in your batch group. People with matching skills are below."
              />
            )}
          </section>

          {post.skills.length ? (
            <section>
              <SectionHeader title="People who might fit" />
              <p className="-mt-2 mb-3 text-sm text-fg-subtle">
                Members open to collaborating, with the most overlapping skills first.
              </p>
              {fits.length ? (
                <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {fits.map((f) => (
                    <li key={f.id}>
                      <Link
                        href={`/people/${f.id}`}
                        className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3 transition-colors hover:border-border-strong"
                      >
                        <Avatar name={f.name} src={f.avatarUrl} size="md" honorable={f.honorable} />
                        <span className="flex min-w-0 flex-1 flex-col gap-1">
                          <span className="flex items-center gap-2">
                            <span className="truncate text-sm font-medium">{f.name}</span>
                            <span className="shrink-0 text-xs text-fg-subtle">
                              {yearLabel(f.yearOfStudy)}
                            </span>
                          </span>
                          <SkillChips skills={f.overlap} matched={f.overlap} max={4} />
                        </span>
                        {interestedIds.has(f.id) ? <Chip tone="accent">Interested</Chip> : null}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-fg-subtle">No one who’s opted in has these skills yet.</p>
              )}
            </section>
          ) : null}
        </>
      ) : null}
    </article>
  );
}
