import { BellOff } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader, SectionHeader } from "@/components/ui/page-header";
import { ListSkeleton } from "@/components/ui/skeleton";
import { InboxList, MarkAllReadButton, type InboxRow } from "@/features/notifications/inbox";
import { istDateString, timeAgo } from "@/lib/dates";
import { requireViewer } from "@/server/authz/viewer";
import { listNotifications } from "@/server/data/notifications";

export const metadata: Metadata = { title: "Notifications" };

export default function NotificationsPage() {
  return (
    <div className="max-w-2xl">
      <PageHeader title="Notifications" />
      <Suspense fallback={<ListSkeleton rows={6} />}>
        <Inbox />
      </Suspense>
    </div>
  );
}

async function Inbox() {
  const viewer = await requireViewer();
  const items = await listNotifications(viewer);
  const now = new Date();
  const today = istDateString(now);

  if (items.length === 0) {
    return (
      <EmptyState
        icon={BellOff}
        title="All caught up."
        body="Join requests, deadlines and mentions land here. Notifications are kept for 90 days."
        action={
          <Button asChild variant="secondary">
            <Link href="/settings">Email settings</Link>
          </Button>
        }
      />
    );
  }

  const rows: (InboxRow & { day: string })[] = items.map((n) => ({
    id: n.id,
    title: n.title,
    body: n.body,
    link: n.link,
    unread: n.readAt === null,
    time: timeAgo(n.createdAt, now),
    iso: n.createdAt.toISOString(),
    category: n.category,
    actor: n.actor ? { name: n.actor.name, avatarUrl: n.actor.avatarUrl } : null,
    day: istDateString(n.createdAt),
  }));
  const todayRows = rows.filter((r) => r.day === today);
  const earlier = rows.filter((r) => r.day !== today);
  const unread = rows.filter((r) => r.unread).length;

  return (
    <>
      <div className="mb-4 flex min-h-11 flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-fg-muted" aria-live="polite">
          {unread ? `${unread} unread` : "All caught up."}
        </p>
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link href="/settings">Email settings</Link>
          </Button>
          {unread ? <MarkAllReadButton /> : null}
        </div>
      </div>
      {todayRows.length ? (
        <section className="mb-8">
          <SectionHeader title="Today" />
          <InboxList items={todayRows} label="Today" />
        </section>
      ) : null}
      {earlier.length ? (
        <section>
          <SectionHeader title="Earlier" />
          <InboxList items={earlier} label="Earlier" />
        </section>
      ) : null}
      <p className="mt-6 text-center text-xs text-fg-subtle">
        Notifications older than 90 days are cleared automatically.
      </p>
    </>
  );
}
