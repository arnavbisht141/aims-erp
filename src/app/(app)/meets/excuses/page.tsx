import { Inbox } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { ListSkeleton } from "@/components/ui/skeleton";
import { ExcuseReviewCard } from "@/features/meets/excuse-review";
import { timeAgo } from "@/lib/dates";
import { can, requireViewer } from "@/server/authz/viewer";
import { listPendingExcuses } from "@/server/data/attendance";

export const metadata: Metadata = { title: "Reasons to review" };

export default function ExcusesPage() {
  return (
    <>
      <PageHeader
        eyebrow={
          <Link href="/meets" className="hover:underline">
            Meets
          </Link>
        }
        title="Reasons to review"
        description="Accepted reasons don't count against anyone's attendance. The member is told either way."
      />
      <Suspense fallback={<ListSkeleton rows={4} />}>
        <Queue />
      </Suspense>
    </>
  );
}

async function Queue() {
  const viewer = await requireViewer();
  if (!can(viewer, "attendance.excuse_review")) return <NotForYou who="council and attendance managers" />;
  const excuses = await listPendingExcuses(viewer);
  const now = new Date();
  if (!excuses.length)
    return (
      <EmptyState icon={Inbox} title="All caught up" body="New reasons show up here as people send them." />
    );
  return (
    <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      {excuses.map((e) => (
        <ExcuseReviewCard
          key={e.recordId}
          excuse={e}
          submittedLabel={e.submittedAt ? timeAgo(e.submittedAt, now) : ""}
        />
      ))}
    </ul>
  );
}
