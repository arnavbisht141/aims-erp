import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { AnnouncementCard } from "@/features/announcements/announcement-card";
import { AnnouncementActions } from "@/features/announcements/announcement-form";
import { MarkSeen } from "@/features/announcements/mark-seen";
import { Comments } from "@/features/comments/comments";
import { requireViewer } from "@/server/authz/viewer";
import { getAnnouncement } from "@/server/data/announcements";

export const metadata: Metadata = { title: "Announcement" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function AnnouncementPage(props: PageProps<"/announcements/[id]">) {
  return (
    <div className="mx-auto max-w-2xl">
      <Link
        href="/announcements"
        className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm text-fg-muted hover:text-fg"
      >
        <ArrowLeft className="size-4" aria-hidden /> All announcements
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
  const a = await getAnnouncement(viewer, id);
  if (!a) notFound();

  return (
    <div className="flex flex-col gap-8">
      <AnnouncementCard a={a} now={new Date()} detail />
      {a.canEdit ? <AnnouncementActions id={a.id} /> : null}
      <div id="comments" className="scroll-mt-20">
        <Comments viewer={viewer} parentType="announcement" parentId={a.id} />
      </div>
      <MarkSeen ids={a.unread ? [a.id] : []} />
    </div>
  );
}
