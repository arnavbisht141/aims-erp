import type { Metadata } from "next";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { AnnouncementForm } from "@/features/announcements/announcement-form";
import { can } from "@/server/authz/access";
import { requireViewer } from "@/server/authz/viewer";

export const metadata: Metadata = { title: "Post an announcement" };

export default function NewAnnouncementPage() {
  return (
    <>
      <PageHeader
        title="Post an announcement"
        description="Say it once, here, instead of in five WhatsApp groups."
      />
      <Suspense fallback={<DetailSkeleton />}>
        <Content />
      </Suspense>
    </>
  );
}

async function Content() {
  const viewer = await requireViewer();
  if (!can(viewer, "announcement.post")) return <NotForYou who="council and announcers" />;
  return <AnnouncementForm />;
}
