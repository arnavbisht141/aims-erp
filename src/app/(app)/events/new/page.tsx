import type { Metadata } from "next";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { EventForm } from "@/features/events/event-form";
import { can } from "@/server/authz/access";
import { requireViewer } from "@/server/authz/viewer";
import { listOrganizerOptions } from "@/server/data/events";

export const metadata: Metadata = { title: "New event" };

export default function NewEventPage() {
  return (
    <>
      <PageHeader title="Plan an event" description="The basics now. Volunteer slots and tasks come after." />
      <Suspense fallback={<DetailSkeleton />}>
        <Content />
      </Suspense>
    </>
  );
}

async function Content() {
  const viewer = await requireViewer();
  if (!can(viewer, "event.manage")) return <NotForYou who="council and event organizers" />;
  const people = await listOrganizerOptions(viewer);
  return <EventForm people={people} viewerId={viewer.memberId} />;
}
