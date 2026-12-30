import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { MeetForm } from "@/features/meets/meet-form";
import { yearLabel } from "@/lib/tiers";
import { can, requireViewer } from "@/server/authz/viewer";
import { getMeetFormOptions } from "@/server/data/meets";
import { listMemberOptions } from "@/server/data/people";

export const metadata: Metadata = { title: "Schedule a meet" };

export default function NewMeetPage() {
  return (
    <>
      <PageHeader
        eyebrow={
          <Link href="/meets" className="hover:underline">
            Meets
          </Link>
        }
        title="Schedule a meet"
        description="Pick who's expected. They get a heads-up, and attendance is checked against this list later."
      />
      <Suspense fallback={<DetailSkeleton />}>
        <NewMeetForm />
      </Suspense>
    </>
  );
}

async function NewMeetForm() {
  const viewer = await requireViewer();
  if (!can(viewer, "meet.create")) return <NotForYou who="council and attendance managers" />;
  const [options, people] = await Promise.all([getMeetFormOptions(viewer), listMemberOptions(viewer)]);
  return (
    <MeetForm
      meetTypes={options.meetTypes}
      projects={options.projects}
      people={people.map((p) => ({
        id: p.id,
        name: p.name,
        avatarUrl: p.avatarUrl,
        year: yearLabel(p.yearOfStudy),
      }))}
    />
  );
}
