import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { MeetForm } from "@/features/meets/meet-form";
import { yearLabel } from "@/lib/tiers";
import { requireViewer } from "@/server/authz/viewer";
import { canViewMeetById, getMeetForEdit, getMeetFormOptions } from "@/server/data/meets";
import { listMemberOptions } from "@/server/data/people";

export const metadata: Metadata = { title: "Edit meet" };

const UUID = /^[0-9a-f-]{36}$/i;

export default function EditMeetPage(props: PageProps<"/meets/[id]/edit">) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <EditMeet params={props.params} />
    </Suspense>
  );
}

async function EditMeet({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const initial = await getMeetForEdit(viewer, id);
  if (!initial) {
    if (await canViewMeetById(viewer, id))
      return <NotForYou who="whoever scheduled this meet, and council" />;
    notFound();
  }
  if (initial.status === "cancelled")
    return <NotForYou title="This meet was cancelled" who="meets that are still on" />;
  const [options, people] = await Promise.all([getMeetFormOptions(viewer), listMemberOptions(viewer)]);
  return (
    <>
      <PageHeader
        eyebrow={
          <Link href={`/meets/${id}`} className="hover:underline">
            {initial.title}
          </Link>
        }
        title="Edit meet"
      />
      <MeetForm
        initial={initial}
        meetTypes={
          options.meetTypes.length ? options.meetTypes : [{ key: initial.type, label: initial.type }]
        }
        projects={options.projects}
        people={people.map((p) => ({
          id: p.id,
          name: p.name,
          avatarUrl: p.avatarUrl,
          year: yearLabel(p.yearOfStudy),
        }))}
      />
    </>
  );
}
