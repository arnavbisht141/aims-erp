import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { PageHeader } from "@/components/ui/page-header";
import { ListSkeleton } from "@/components/ui/skeleton";
import { ImportReviewScreen } from "@/features/meets/import-review";
import { SOURCE_LABELS } from "@/features/meets/labels";
import { can, requireViewer } from "@/server/authz/viewer";
import { getImportReview } from "@/server/data/attendance";

export const metadata: Metadata = { title: "Review attendance" };

const UUID = /^[0-9a-f-]{36}$/i;

export default function ImportReviewPage(props: PageProps<"/meets/[id]/attendance/import/[importId]">) {
  return (
    <Suspense fallback={<ListSkeleton rows={8} />}>
      <Review params={props.params} />
    </Suspense>
  );
}

async function Review({ params }: { params: Promise<{ id: string; importId: string }> }) {
  const viewer = await requireViewer();
  const { id, importId } = await params;
  if (!UUID.test(id) || !UUID.test(importId)) notFound();
  if (!can(viewer, "attendance.record")) return <NotForYou who="attendance managers and council" />;
  const review = await getImportReview(viewer, importId);
  if (!review || review.meet?.id !== id) notFound();
  return (
    <>
      <PageHeader
        eyebrow={
          <Link href={`/meets/${id}/attendance`} className="hover:underline">
            {review.meet.title}
          </Link>
        }
        title="Review matches"
        description={`${review.fileName ?? SOURCE_LABELS[review.source]}. Sort anything that needs you, check the lists, then commit. Absentees get a nudge to explain.`}
      />
      <ImportReviewScreen review={review} backHref={`/meets/${id}/attendance`} />
    </>
  );
}
