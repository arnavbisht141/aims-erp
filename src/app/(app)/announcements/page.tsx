import { Megaphone, Plus, Trophy } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { ListSkeleton } from "@/components/ui/skeleton";
import { LinkTabs } from "@/components/ui/tabs";
import { AnnouncementCard } from "@/features/announcements/announcement-card";
import { MarkSeen } from "@/features/announcements/mark-seen";
import { oneOf, type SP } from "@/lib/search-params";
import { can } from "@/server/authz/access";
import { requireViewer } from "@/server/authz/viewer";
import { listAnnouncements } from "@/server/data/announcements";

export const metadata: Metadata = { title: "Announcements" };

const DESCRIPTION = "What's happening in AIMS, and the wins worth celebrating.";

export default function AnnouncementsPage(props: PageProps<"/announcements">) {
  return (
    <div className="mx-auto max-w-2xl">
      <Suspense fallback={<PageHeader title="Announcements" description={DESCRIPTION} />}>
        <Header />
      </Suspense>
      <Suspense fallback={<ListSkeleton rows={4} />}>
        <Content searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

async function Header() {
  const viewer = await requireViewer();
  return (
    <PageHeader
      title="Announcements"
      description={DESCRIPTION}
      actions={
        can(viewer, "announcement.post") ? (
          <Button asChild>
            <Link href="/announcements/new">
              <Plus /> Post
            </Link>
          </Button>
        ) : null
      }
    />
  );
}

async function Content({ searchParams }: { searchParams: Promise<SP> }) {
  const viewer = await requireViewer();
  const sp = await searchParams;
  const kind = oneOf(sp, "kind", ["win"] as const);
  const items = await listAnnouncements(viewer, { kind });
  const now = new Date();
  const unread = items.filter((a) => a.unread).map((a) => a.id);

  return (
    <>
      <LinkTabs
        label="Announcement kinds"
        items={[
          { href: "/announcements", label: "All", active: !kind },
          { href: "/announcements?kind=win", label: "Wins", active: kind === "win" },
        ]}
      />
      {items.length === 0 ? (
        kind === "win" ? (
          <EmptyState
            icon={Trophy}
            title="No wins posted yet"
            body="Shipped a project or landed an internship? Tell council, and it'll go up here."
          />
        ) : (
          <EmptyState
            icon={Megaphone}
            title="All quiet for now"
            body="Announcements from council show up here, newest first."
          />
        )
      ) : (
        <div className="flex flex-col gap-4">
          {items.map((a) => (
            <AnnouncementCard key={a.id} a={a} now={now} />
          ))}
        </div>
      )}
      <MarkSeen ids={unread} />
    </>
  );
}
