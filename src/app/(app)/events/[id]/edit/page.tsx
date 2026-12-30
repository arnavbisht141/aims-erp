import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { EventForm } from "@/features/events/event-form";
import { requireViewer } from "@/server/authz/viewer";
import { getEventForEdit, listOrganizerOptions } from "@/server/data/events";

export const metadata: Metadata = { title: "Edit event" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function EditEventPage(props: PageProps<"/events/[id]/edit">) {
  return (
    <>
      <PageHeader title="Edit event" />
      <Suspense fallback={<DetailSkeleton />}>
        <Content params={props.params} />
      </Suspense>
    </>
  );
}

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const data = await getEventForEdit(viewer, id);
  if (!data) notFound();
  if (!data.canManage) return <NotForYou who="this event's organizers and council" />;
  const people = await listOrganizerOptions(viewer);
  // Current organizers stay listed even if they've since graduated.
  const known = new Set(people.map((p) => p.id));
  const extra = data.organizers.filter((o) => !known.has(o.id));
  return <EventForm event={data.event} people={[...people, ...extra]} viewerId={viewer.memberId} />;
}
