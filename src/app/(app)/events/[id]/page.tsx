import { ArrowLeft, CalendarDays, Clapperboard, MapPin, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PersonChip } from "@/components/shared/person-chip";
import { RichText } from "@/components/shared/rich-text";
import { Button } from "@/components/ui/button";
import { ListGroup, ListRow } from "@/components/ui/list-row";
import { SectionHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status";
import { CONTENT_PLATFORM_LABELS } from "@/features/content/schema";
import { CONTENT_STATUS_DEFS } from "@/features/content/status";
import { EventActions } from "@/features/events/event-form";
import { SlotList } from "@/features/events/slot-list";
import { EVENT_STATUS_DEFS, eventDateRange } from "@/features/events/status";
import { TaskList } from "@/features/tasks/task-list";
import { formatShortDate, istDateString } from "@/lib/dates";
import { requireViewer } from "@/server/authz/viewer";
import { getEvent } from "@/server/data/events";

export const metadata: Metadata = { title: "Event" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function EventPage(props: PageProps<"/events/[id]">) {
  return (
    <div className="mx-auto max-w-3xl">
      <Link
        href="/events"
        className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm text-fg-muted hover:text-fg"
      >
        <ArrowLeft className="size-4" aria-hidden /> All events
      </Link>
      <Suspense fallback={<DetailSkeleton />}>
        <Content params={props.params} />
      </Suspense>
    </div>
  );
}

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const e = await getEvent(viewer, id);
  if (!e) notFound();
  const openTasks = e.tasks.filter((t) => t.status !== "done").length;

  return (
    <article className="flex flex-col gap-8">
      <header className="flex flex-col gap-3">
        <div>
          <StatusBadge status={EVENT_STATUS_DEFS[e.status]} />
        </div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          {e.name}
        </h1>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-fg-muted">
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays className="size-4" aria-hidden /> {eventDateRange(e.startsOn, e.endsOn)}
          </span>
          {e.venue ? (
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="size-4" aria-hidden /> {e.venue}
            </span>
          ) : null}
        </p>
        {e.organizers.length ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="text-sm text-fg-subtle">Organized by</span>
            {e.organizers.map((o) => (
              <PersonChip key={o.id} person={o} />
            ))}
          </div>
        ) : null}
        {e.descriptionMd ? <RichText text={e.descriptionMd} className="text-fg-muted" /> : null}
        {e.canManage ? (
          <div className="pt-1">
            <EventActions id={e.id} canDelete={e.canDelete} />
          </div>
        ) : null}
      </header>

      <section aria-labelledby="slots-heading">
        <h2 id="slots-heading" className="mb-1 text-base font-semibold">
          Volunteer slots
        </h2>
        <p className="mb-3 text-sm text-fg-subtle">
          {e.canManage
            ? "You can see who signed up for each slot."
            : "Pick a slot you can actually make. You can cancel if plans change."}
        </p>
        <SlotList
          eventId={e.id}
          slots={e.slots}
          canManage={e.canManage}
          canVolunteer={e.canVolunteer}
          defaultDate={e.startsOn}
        />
      </section>

      <section>
        <SectionHeader
          title="Tasks"
          count={e.tasks.length ? openTasks : undefined}
          action={
            e.canAddTasks ? (
              <Button asChild variant="ghost">
                <Link href={`/tasks/new?context=event:${e.id}`}>
                  <Plus /> Add task
                </Link>
              </Button>
            ) : null
          }
        />
        {e.tasks.length ? (
          <TaskList
            tasks={e.tasks}
            today={istDateString(new Date())}
            viewerId={viewer.memberId}
            hideContext
          />
        ) : (
          <p className="text-sm text-fg-subtle">
            {e.canAddTasks
              ? "No tasks linked yet. Split the work up and assign it."
              : "No tasks you can see are linked to this event."}
          </p>
        )}
      </section>

      {e.content.length ? (
        <section>
          <SectionHeader title="Content" count={e.content.length} />
          <ListGroup>
            {e.content.map((c) => (
              <ListRow
                key={c.id}
                href={`/content/${c.id}`}
                leading={
                  <span className="flex size-10 items-center justify-center rounded-xl bg-surface-sunken text-fg-muted">
                    <Clapperboard className="size-5" aria-hidden />
                  </span>
                }
                title={c.title}
                meta={`${CONTENT_PLATFORM_LABELS[c.platform]}${c.plannedFor ? ` · ${formatShortDate(c.plannedFor)}` : ""}`}
                trailing={<StatusBadge status={CONTENT_STATUS_DEFS[c.status]} />}
              />
            ))}
          </ListGroup>
        </section>
      ) : null}
    </article>
  );
}
