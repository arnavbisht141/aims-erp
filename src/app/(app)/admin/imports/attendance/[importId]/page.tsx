import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { PageHeader } from "@/components/ui/page-header";
import { ListSkeleton } from "@/components/ui/skeleton";
import { ImportReviewScreen } from "@/features/meets/import-review";
import { can, requireViewer } from "@/server/authz/viewer";
import { getImportReview } from "@/server/data/attendance";

export const metadata: Metadata = { title: "Review past attendance" };

export default function MigrationReviewPage(props: PageProps<"/admin/imports/attendance/[importId]">) {
  return (
    <Suspense fallback={<ListSkeleton rows={8} />}>
      <Review params={props.params} />
    </Suspense>
  );
}

async function Review({ params }: { params: Promise<{ importId: string }> }) {
  const viewer = await requireViewer();
  const { importId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(importId)) notFound();
  if (!can(viewer, "data.import")) return <NotForYou who="the tech admin" />;
  const review = await getImportReview(viewer, importId);
  if (!review || review.source !== "csv_migration") notFound();
  return (
    <>
      <PageHeader
        eyebrow={
          <Link href="/admin/imports/attendance" className="hover:underline">
            Past attendance
          </Link>
        }
        title="Review past attendance"
        description="Each title + date + type becomes one historical meet. Sort the rows that need you, then commit. Nobody gets notified about old meets."
      />
      <ImportReviewScreen review={review} backHref="/admin/imports/attendance" />
    </>
  );
}
