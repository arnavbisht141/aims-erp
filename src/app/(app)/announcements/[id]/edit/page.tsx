import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { AnnouncementForm } from "@/features/announcements/announcement-form";
import { requireViewer } from "@/server/authz/viewer";
import { getAnnouncementForEdit } from "@/server/data/announcements";

export const metadata: Metadata = { title: "Edit announcement" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function EditAnnouncementPage(props: PageProps<"/announcements/[id]/edit">) {
  return (
    <>
      <PageHeader title="Edit announcement" />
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
  const data = await getAnnouncementForEdit(viewer, id);
  if (!data) notFound();
  if (!data.canEdit) return <NotForYou who="the person who posted it and announcers" />;
  return <AnnouncementForm announcement={data.announcement} />;
}
