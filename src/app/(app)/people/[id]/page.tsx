import { Mail, MessageCircle, Pencil, Rocket } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CopyButton } from "@/components/shared/copy-button";
import { TierChip } from "@/components/shared/tier-chip";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { SectionHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { BadgeTile } from "@/features/people/badge-tile";
import { LinkIcon } from "@/features/people/link-icon";
import { LINK_LABELS, type LinkPlatform } from "@/lib/schemas/profile";
import { hostname } from "@/lib/format";
import { yearLabel } from "@/lib/tiers";
import { requireViewer } from "@/server/authz/viewer";
import { getProfile } from "@/server/data/people";

export const metadata: Metadata = { title: "Profile" };

export default function ProfilePage(props: PageProps<"/people/[id]">) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <ProfileContent params={props.params} />
    </Suspense>
  );
}

async function ProfileContent({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const p = await getProfile(viewer, id);
  if (!p) notFound();

  return (
    <article className="flex flex-col gap-8">
      <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-4 sm:gap-6">
          <Avatar name={p.name} src={p.avatarUrl} size="xl" honorable={p.tier === "honorable"} />
          <div className="min-w-0">
            <h1 className="font-display text-2xl leading-tight font-bold tracking-tight text-balance sm:text-3xl">
              {p.name}
            </h1>
            <p className="mt-1 text-fg-muted">
              {[p.pronouns, p.isAlumni ? "Alumni" : yearLabel(p.yearOfStudy)].filter(Boolean).join(" · ")}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <TierChip tier={p.tier} title={p.title} />
              {p.roles.map((r) => (
                <Chip key={r.key} tone="outline">
                  {r.label}
                </Chip>
              ))}
              {p.openToCollab ? <Chip tone="success">Open to collab</Chip> : null}
            </div>
          </div>
        </div>
        {p.canEdit ? (
          <Button asChild variant="secondary">
            <Link href={p.isSelf ? "/settings" : `/settings?member=${p.id}`}>
              <Pencil /> Edit profile
            </Link>
          </Button>
        ) : null}
      </header>

      {p.bio ? <p className="max-w-prose text-lg leading-relaxed text-pretty">{p.bio}</p> : null}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex flex-col gap-8">
          {p.skills.length ? (
            <section>
              <SectionHeader title="Skills" />
              <div className="flex flex-wrap gap-2">
                {p.skills.map((s) => (
                  <Link
                    key={s}
                    href={`/people?skill=${encodeURIComponent(s)}`}
                    className="rounded-full border border-border bg-surface px-3 py-1.5 text-sm hover:border-border-strong"
                  >
                    {s}
                  </Link>
                ))}
              </div>
            </section>
          ) : null}
          {p.interests.length ? (
            <section>
              <SectionHeader title="Into" />
              <div className="flex flex-wrap gap-2">
                {p.interests.map((s) => (
                  <span key={s} className="rounded-full bg-surface-sunken px-3 py-1.5 text-sm text-fg-muted">
                    {s}
                  </span>
                ))}
              </div>
            </section>
          ) : null}
          <section>
            <SectionHeader title="Badges" count={p.badges.length} />
            {p.badges.length ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {p.badges.map((b) => (
                  <BadgeTile key={`${b.key}-${b.level}`} badge={b} />
                ))}
              </div>
            ) : (
              <p className="text-sm text-fg-subtle">
                No badges yet. They come from showing up, shipping and helping out.
              </p>
            )}
          </section>
          <section>
            <SectionHeader title="Projects" count={p.projects.length} />
            {p.projects.length ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {p.projects.map((pr) => (
                  <Link
                    key={pr.id}
                    href={`/projects/${pr.slug}`}
                    className="flex flex-col gap-1 rounded-xl border border-border bg-surface p-4 hover:border-border-strong"
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium">{pr.title}</span>
                      {pr.status === "completed" ? (
                        <Chip tone="success" icon={<Rocket aria-hidden />}>
                          Shipped
                        </Chip>
                      ) : null}
                    </span>
                    <span className="line-clamp-2 text-sm text-fg-muted">{pr.tagline}</span>
                    <span className="text-sm text-fg-subtle capitalize">{pr.roleTitle ?? pr.role}</span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="text-sm text-fg-subtle">Not on a project yet.</p>
            )}
          </section>
        </div>

        <aside className="flex flex-col gap-4">
          <Card className="divide-y divide-border">
            {p.email ? (
              <div className="flex items-center gap-2 px-4 py-2">
                <Mail className="size-4 shrink-0 text-fg-subtle" aria-hidden />
                <a href={`mailto:${p.email}`} className="min-w-0 flex-1 truncate text-sm hover:underline">
                  {p.email}
                </a>
                <CopyButton value={p.email} label="email" />
              </div>
            ) : null}
            {p.phone ? (
              <div className="flex items-center gap-2 px-4 py-2">
                <MessageCircle className="size-4 shrink-0 text-fg-subtle" aria-hidden />
                <a
                  href={`https://wa.me/${p.phone.replace(/\D/g, "")}`}
                  target="_blank"
                  rel="noreferrer"
                  className="min-w-0 flex-1 truncate text-sm hover:underline"
                >
                  {p.phone}
                </a>
                <CopyButton value={p.phone} label="phone number" />
              </div>
            ) : null}
            {p.rollNo ? (
              <div className="flex items-center gap-2 px-4 py-2">
                <span className="w-4 shrink-0 text-center text-xs font-bold text-fg-subtle">#</span>
                <span className="tabular min-w-0 flex-1 truncate text-sm">{p.rollNo}</span>
                <CopyButton value={p.rollNo} label="roll number" />
              </div>
            ) : null}
          </Card>
          {p.links.length ? (
            <Card className="divide-y divide-border">
              {p.links.map((l) => (
                <a
                  key={l.id}
                  href={l.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-h-12 items-center gap-3 px-4 py-2 text-sm hover:bg-surface-sunken"
                >
                  <LinkIcon platform={l.platform} className="size-4 text-fg-subtle" />
                  <span className="font-medium">{LINK_LABELS[l.platform as LinkPlatform] ?? "Link"}</span>
                  <span className="ml-auto truncate text-fg-subtle">{hostname(l.url)}</span>
                </a>
              ))}
            </Card>
          ) : null}
        </aside>
      </div>
    </article>
  );
}
