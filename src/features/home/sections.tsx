import {
  CalendarPlus,
  CheckCircle2,
  Clock,
  ExternalLink,
  GraduationCap,
  ListTodo,
  MapPin,
  MessageSquareText,
  Pin,
  Rocket,
  Trophy,
  UserPlus,
  Users,
  Video,
  Vote,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { ListGroup, ListRow } from "@/components/ui/list-row";
import { SectionHeader } from "@/components/ui/page-header";
import { ProgressRing } from "@/components/ui/progress-ring";
import { formatTime, formatWeekday, istParts, relativeDays, timeAgo } from "@/lib/dates";
import { firstName } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { HomeFeed, NeedsYouItem } from "@/server/data/home";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function RowIcon({ icon: Icon, tone = "neutral" }: { icon: LucideIcon; tone?: "neutral" | "win" }) {
  return (
    <span
      className={cn(
        "flex size-10 items-center justify-center rounded-lg",
        tone === "win" && "bg-tier-honorable-soft text-tier-honorable",
        tone === "neutral" && "bg-surface-sunken text-fg-muted",
      )}
    >
      <Icon className="size-5" aria-hidden />
    </span>
  );
}

function Section({
  title,
  action,
  children,
  count,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  count?: number;
}) {
  return (
    <section aria-label={title}>
      <SectionHeader title={title} action={action} count={count} />
      {children}
    </section>
  );
}

function SeeAll({ href, label = "See all" }: { href: string; label?: string }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center text-sm font-medium text-accent-ink hover:underline"
    >
      {label}
    </Link>
  );
}

/* 1. Greeting ------------------------------------------------------------------------------------ */

export function Greeting({ name, needsYou, now }: { name: string; needsYou: number; now: Date }) {
  const line =
    needsYou === 0
      ? "Nothing needs you right now. Go build something."
      : needsYou === 1
        ? "One thing needs you"
        : `${needsYou} things need you`;
  return (
    <header>
      <p className="text-sm text-fg-subtle">{formatWeekday(now)}</p>
      <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
        Hey {firstName(name)}
      </h1>
      <p className="mt-2 text-fg-muted">{line}</p>
    </header>
  );
}

/* 2. Up next ------------------------------------------------------------------------------------- */

export function UpNext({ meet, now }: { meet: HomeFeed["upNext"]; now: Date }) {
  if (!meet) return null;
  const p = istParts(meet.startsAt);
  const when = relativeDays(meet.startsAt, now);
  const online = meet.mode !== "offline";
  return (
    <Section title="Up next">
      <Card className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-6">
        <div className="flex min-w-0 flex-1 items-start gap-4">
          <div
            className="tabular flex w-14 shrink-0 flex-col items-center rounded-lg border border-border bg-surface-sunken py-2"
            aria-hidden
          >
            <span className="text-xs font-medium text-accent-ink">{MONTHS[p.month - 1]}</span>
            <span className="font-display text-2xl leading-none font-bold">{p.day}</span>
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Chip tone="accent">{meet.typeLabel}</Chip>
              <span className="text-sm text-fg-subtle">{when.charAt(0).toUpperCase() + when.slice(1)}</span>
            </div>
            <Link
              href={`/meets/${meet.id}`}
              className="mt-1 block font-display text-lg leading-snug font-semibold hover:underline"
            >
              {meet.title}
            </Link>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fg-muted">
              <span className="tabular inline-flex items-center gap-1">
                <Clock className="size-4" aria-hidden />
                {formatTime(meet.startsAt)}–{formatTime(meet.endsAt)}
              </span>
              {meet.location ? (
                <span className="inline-flex min-w-0 items-center gap-1">
                  <MapPin className="size-4 shrink-0" aria-hidden />
                  <span className="truncate">{meet.location}</span>
                </span>
              ) : null}
              {online && !meet.location ? (
                <span className="inline-flex items-center gap-1">
                  <Video className="size-4" aria-hidden />
                  Online
                </span>
              ) : null}
            </p>
          </div>
        </div>
        <div className="flex gap-2 sm:shrink-0">
          {online && meet.meetLink ? (
            <Button asChild className="flex-1 sm:flex-none">
              <a href={meet.meetLink} target="_blank" rel="noreferrer">
                <ExternalLink aria-hidden />
                Join link
              </a>
            </Button>
          ) : null}
          <Button asChild variant="secondary" className="flex-1 sm:flex-none">
            <a href={`/meets/${meet.id}/calendar`} download>
              <CalendarPlus aria-hidden />
              Add to calendar
            </a>
          </Button>
        </div>
      </Card>
    </Section>
  );
}

/* 3. Needs you ----------------------------------------------------------------------------------- */

function dueLabel(due: Date | null, now: Date, prefix: string): string | null {
  if (!due) return null;
  if (due.getTime() < now.getTime()) return "Overdue";
  const r = relativeDays(due, now);
  return `${prefix} ${r}`;
}

/** Urgency as coloured text in the meta line, so the title keeps the row's width on a phone. */
function DueText({ due, now, prefix = "Closes" }: { due: Date | null; now: Date; prefix?: string }) {
  if (!due) return <span>Rolling</span>;
  const ms = due.getTime() - now.getTime();
  const days = ms / 86_400_000;
  const tone =
    ms < 0 ? "text-fg-subtle" : days <= 3 ? "text-danger" : days <= 7 ? "text-warning" : "text-fg-subtle";
  const r = relativeDays(due, now);
  return <span className={cn("font-medium", tone)}>{ms < 0 ? "Closed" : `${prefix} ${r}`}</span>;
}

function NeedsYouRow({ item, now }: { item: NeedsYouItem; now: Date }) {
  switch (item.kind) {
    case "vote":
      return (
        <ListRow
          href={`/polls/${item.id}`}
          leading={<RowIcon icon={Vote} />}
          title={item.title}
          meta={item.due ? <DueText due={item.due} now={now} /> : "Open now. Takes one tap."}
        />
      );
    case "excuse":
      return (
        <ListRow
          href={`/meets/${item.meetId}#your-attendance`}
          leading={<RowIcon icon={MessageSquareText} />}
          title={`Missed ${item.title}?`}
          meta="Tell us why. Takes 10 seconds."
        />
      );
    case "join_request":
      return (
        <ListRow
          href={`/projects/${item.projectSlug}#requests`}
          leading={<RowIcon icon={UserPlus} />}
          title={`${firstName(item.memberName)} wants to join ${item.projectTitle}`}
          meta="Accept or decline"
        />
      );
    case "task":
      return (
        <ListRow
          href={`/tasks/${item.id}`}
          leading={<RowIcon icon={ListTodo} />}
          title={item.title}
          meta={dueLabel(item.due, now, "Due") ?? undefined}
          trailing={item.status === "in_progress" ? <Chip tone="info">In progress</Chip> : null}
        />
      );
    case "deadline":
      return (
        <ListRow
          href={`/opportunities/${item.id}`}
          leading={<RowIcon icon={Clock} />}
          title={item.title}
          meta={
            <>
              <DueText due={item.due} now={now} /> · {item.organisation}
            </>
          }
        />
      );
  }
}

export function NeedsYou({ items, now }: { items: NeedsYouItem[]; now: Date }) {
  return (
    <Section title="Needs you" count={items.length || undefined}>
      {items.length ? (
        <ListGroup>
          {items.slice(0, 8).map((item) => (
            <NeedsYouRow key={item.key} item={item} now={now} />
          ))}
        </ListGroup>
      ) : (
        <p className="flex items-center gap-2 rounded-xl border border-dashed border-border-strong px-4 py-4 text-sm text-fg-muted">
          <CheckCircle2 className="size-5 shrink-0 text-success" aria-hidden />
          All caught up. No votes, excuses or deadlines waiting on you.
        </p>
      )}
    </Section>
  );
}

/* 4. For you ------------------------------------------------------------------------------------- */

export function ForYou({ forYou, now }: { forYou: HomeFeed["forYou"]; now: Date }) {
  const { collab, openRoles, newOpportunities, learning } = forYou;
  const hasAnything = collab.length + openRoles.length + newOpportunities.length > 0 || learning;
  return (
    <Section title="For you">
      {hasAnything ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {learning ? (
            <Card className="flex items-center gap-4 p-4 lg:col-span-2">
              <ProgressRing
                percent={learning.percent}
                size={56}
                label={`${learning.percent}% of your learning done`}
              />
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {learning.completed === learning.total
                    ? "Learning checklist done. Nicely handled."
                    : `${learning.completed} of ${learning.total} learning items done`}
                </p>
                {learning.next[0] ? (
                  <p className="truncate text-sm text-fg-muted">
                    Next: {learning.next[0].title}
                    {learning.next[0].dueDate ? ` · due ${relativeDays(learning.next[0].dueDate, now)}` : ""}
                  </p>
                ) : null}
              </div>
              <Button asChild variant="secondary" size="sm">
                <Link href="/learning">Open</Link>
              </Button>
            </Card>
          ) : null}
          {collab.length ? (
            <div>
              <p className="mb-2 text-sm font-medium text-fg-muted">Teams looking for your skills</p>
              <ListGroup>
                {collab.map((c) => (
                  <ListRow
                    key={c.id}
                    href={`/collab/${c.id}`}
                    leading={<RowIcon icon={Users} />}
                    title={c.title}
                    meta={`${firstName(c.authorName)} · ${c.skills.slice(0, 3).join(", ")}`}
                  />
                ))}
              </ListGroup>
            </div>
          ) : null}
          {openRoles.length ? (
            <div>
              <p className="mb-2 text-sm font-medium text-fg-muted">Open roles that fit you</p>
              <ListGroup>
                {openRoles.map((r) => (
                  <ListRow
                    key={`${r.projectSlug}:${r.roleTitle}`}
                    href={`/projects/${r.projectSlug}`}
                    leading={<RowIcon icon={Rocket} />}
                    title={r.roleTitle}
                    meta={r.projectTitle}
                  />
                ))}
              </ListGroup>
            </div>
          ) : null}
          {newOpportunities.length ? (
            <div>
              <p className="mb-2 text-sm font-medium text-fg-muted">Fresh opportunities</p>
              <ListGroup>
                {newOpportunities.map((o) => (
                  <ListRow
                    key={o.id}
                    href={`/opportunities/${o.id}`}
                    leading={<RowIcon icon={GraduationCap} />}
                    title={o.title}
                    meta={
                      <>
                        <DueText due={o.deadline} now={now} /> · {o.organisation}
                      </>
                    }
                  />
                ))}
              </ListGroup>
            </div>
          ) : null}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-border-strong px-4 py-4 text-sm text-fg-muted">
          Add skills to{" "}
          <Link href="/me" className="font-medium text-accent-ink hover:underline">
            your profile
          </Link>{" "}
          and we&apos;ll match you with teams and open roles.
        </p>
      )}
    </Section>
  );
}

/* 5. Announcements and wins ---------------------------------------------------------------------- */

export function Announcements({
  items,
  shipped,
  now,
  canPost,
}: {
  items: HomeFeed["announcements"];
  shipped: HomeFeed["shipped"];
  now: Date;
  canPost: boolean;
}) {
  if (!items.length && !shipped.length) {
    return canPost ? (
      <Section title="Announcements">
        <p className="rounded-xl border border-dashed border-border-strong px-4 py-4 text-sm text-fg-muted">
          Quiet in here.{" "}
          <Link href="/announcements/new" className="font-medium text-accent-ink hover:underline">
            Post an announcement
          </Link>
        </p>
      </Section>
    ) : null;
  }
  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      {items.length ? (
        <Section title="Announcements" action={<SeeAll href="/announcements" />}>
          <ListGroup>
            {items.map((a) => (
              <Link
                key={a.id}
                href={`/announcements/${a.id}`}
                className="flex gap-3 px-4 py-3 transition-colors hover:bg-surface-sunken"
              >
                <RowIcon
                  icon={a.kind === "win" ? Trophy : a.pinned ? Pin : MessageSquareText}
                  tone={a.kind === "win" ? "win" : "neutral"}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    {a.unread ? (
                      <span className="size-2 shrink-0 rounded-full bg-accent" aria-label="New" />
                    ) : null}
                    <span className="truncate text-sm font-medium">{a.title}</span>
                    {a.important ? <Chip tone="warning">Important</Chip> : null}
                  </span>
                  <span className="mt-0.5 line-clamp-2 text-sm text-fg-muted">{a.bodyPreview}</span>
                  <span className="mt-1 block text-xs text-fg-subtle">
                    {a.authorName ? `${a.authorName} · ` : ""}
                    {timeAgo(a.createdAt, now)}
                  </span>
                </span>
              </Link>
            ))}
          </ListGroup>
        </Section>
      ) : null}
      {shipped.length ? (
        <Section title="Recently shipped" action={<SeeAll href="/projects/showcase" label="Showcase" />}>
          <ListGroup>
            {shipped.map((p) => (
              <ListRow
                key={p.slug}
                href={`/projects/${p.slug}`}
                leading={<RowIcon icon={Rocket} tone="win" />}
                title={p.title}
                meta={p.tagline}
              />
            ))}
          </ListGroup>
        </Section>
      ) : null}
    </div>
  );
}

/* Run the society (council, admins, role holders) -------------------------------------------------- */

export function RunTheSociety({ items }: { items: HomeFeed["society"] }) {
  return (
    <Section title="Run the society">
      {items.length ? (
        <ListGroup>
          {items.map((i) => (
            <ListRow
              key={i.key}
              href={i.href}
              title={i.label}
              trailing={
                <Chip tone="accent" className="tabular">
                  {i.count}
                </Chip>
              }
            />
          ))}
        </ListGroup>
      ) : (
        <p className="flex items-center gap-2 rounded-xl border border-dashed border-border-strong px-4 py-4 text-sm text-fg-muted">
          <CheckCircle2 className="size-5 shrink-0 text-success" aria-hidden />
          Queues are clear
        </p>
      )}
    </Section>
  );
}
