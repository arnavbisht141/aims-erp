import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { PageHeader } from "@/components/ui/page-header";
import { ListSkeleton } from "@/components/ui/skeleton";
import { ManualMarking } from "@/features/meets/manual-marking";
import { yearLabel } from "@/lib/tiers";
import { can, requireViewer } from "@/server/authz/viewer";
import { getManualMarking } from "@/server/data/attendance";
import { listMemberOptions } from "@/server/data/people";

export const metadata: Metadata = { title: "Mark attendance" };

export default function ManualMarkingPage(props: PageProps<"/meets/[id]/attendance/manual">) {
  return (
    <Suspense fallback={<ListSkeleton rows={8} />}>
      <Marking params={props.params} />
    </Suspense>
  );
}

async function Marking({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  if (!can(viewer, "attendance.record")) return <NotForYou who="attendance managers and council" />;
  const [data, people] = await Promise.all([getManualMarking(viewer, id), listMemberOptions(viewer)]);
  if (!data) notFound();
  if (data.meet.status === "cancelled")
    return <NotForYou title="This meet was cancelled" who="meets that happened" />;
  return (
    <>
      <PageHeader
        eyebrow={
          <Link href={`/meets/${id}/attendance`} className="hover:underline">
            {data.meet.title}
          </Link>
        }
        title="Mark by hand"
        description="Taps save instantly. When you're done, everyone still unmarked becomes absent and gets a nudge to explain."
      />
      <ManualMarking
        meetId={id}
        rows={data.rows}
        completed={data.meet.status === "completed"}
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
