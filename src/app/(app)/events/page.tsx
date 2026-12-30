import { CalendarDays, MapPin, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { ListGroup, ListRow } from "@/components/ui/list-row";
import { PageHeader, SectionHeader } from "@/components/ui/page-header";
import { ListSkeleton } from "@/components/ui/skeleton";
import { DateTile, eventDateRange } from "@/features/events/status";
import { can } from "@/server/authz/access";
import { requireViewer } from "@/server/authz/viewer";
import { listEvents, type EventListItem } from "@/server/data/events";

export const metadata: Metadata = { title: "Events" };

const DESCRIPTION = "Fests, hackathons and workshop series: the things bigger than a meet.";

export default function EventsPage() {
  return (
    <>
      <Suspense fallback={<PageHeader title="Events" description={DESCRIPTION} />}>
        <Header />
      </Suspense>
      <Suspense fallback={<ListSkeleton rows={4} />}>
        <Content />
      </Suspense>
    </>
  );
}

async function Header() {
  const viewer = await requireViewer();
  return (
    <PageHeader
      title="Events"
      description={DESCRIPTION}
      actions={
        can(viewer, "event.manage") ? (
          <Button asChild>
            <Link href="/events/new">
              <Plus /> New event
            </Link>
          </Button>
        ) : null
      }
    />
  );
}

function EventRow({ e }: { e: EventListItem }) {
  return (
    <ListRow
      href={`/events/${e.id}`}
      leading={<DateTile date={e.startsOn} muted={e.status === "done"} />}
      title={e.name}
      meta={
        <span className="flex flex-wrap items-center gap-x-2">
          <span>{eventDateRange(e.startsOn, e.endsOn)}</span>
          {e.venue ? (
            <span className="inline-flex items-center gap-1">
              · <MapPin className="size-3.5" aria-hidden /> {e.venue}
            </span>
          ) : null}
        </span>
      }
      trailing={
        e.mySignups > 0 ? (
          <Chip tone="success">You&apos;re volunteering</Chip>
        ) : e.status !== "done" && e.openSpots > 0 ? (
          <Chip tone="accent">
            {e.openSpots} volunteer spot{e.openSpots === 1 ? "" : "s"}
          </Chip>
        ) : null
      }
    />
  );
}

async function Content() {
  const viewer = await requireViewer();
  const events = await listEvents(viewer);
  if (!events) return <NotForYou who="AIMS members" />;
  if (events.length === 0) {
    return (
      <EmptyState
        icon={CalendarDays}
        title="No events yet"
        body="When AIMS plans something bigger than a meet, it'll show up here."
      />
    );
  }

  const groups: { title: string; items: EventListItem[] }[] = [
    { title: "Happening now", items: events.filter((e) => e.status === "live") },
    { title: "Coming up", items: events.filter((e) => e.status === "planning") },
    { title: "Done", items: events.filter((e) => e.status === "done") },
  ];

  return (
    <div className="flex flex-col gap-8">
      {groups
        .filter((g) => g.items.length)
        .map((g) => (
          <section key={g.title}>
            <SectionHeader title={g.title} count={g.items.length} />
            <ListGroup>
              {g.items.map((e) => (
                <EventRow key={e.id} e={e} />
              ))}
            </ListGroup>
          </section>
        ))}
    </div>
  );
}
