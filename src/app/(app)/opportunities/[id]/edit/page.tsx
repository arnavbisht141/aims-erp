import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { OpportunityForm } from "@/features/opportunities/opportunity-form";
import { istDateString } from "@/lib/dates";
import { requireViewer } from "@/server/authz/viewer";
import {
  canViewOpportunityById,
  getEditableOpportunity,
  listOpportunityTagSuggestions,
} from "@/server/data/opportunities";

export const metadata: Metadata = { title: "Edit opportunity" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function EditOpportunityPage(props: PageProps<"/opportunities/[id]/edit">) {
  return (
    <div className="mx-auto w-full max-w-2xl">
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
  const o = await getEditableOpportunity(viewer, id);
  if (!o) {
    if (!(await canViewOpportunityById(viewer, id))) notFound();
    return <NotForYou who="the person who posted it and moderators" title="You can't edit this one" />;
  }
  const tags = await listOpportunityTagSuggestions(viewer);
  return (
    <>
      <PageHeader
        eyebrow={
          <Link href={`/opportunities/${o.id}`} className="hover:text-fg">
            ← Back to the post
          </Link>
        }
        title="Edit opportunity"
      />
      <OpportunityForm
        mode="edit"
        id={o.id}
        tagSuggestions={tags}
        today={istDateString(new Date())}
        initial={{
          link: o.link,
          title: o.title,
          organisation: o.organisation,
          type: o.type,
          deadline: o.deadline ? istDateString(o.deadline) : "",
          locationKind: o.locationKind,
          locationText: o.locationText ?? "",
          eligibleYears: o.eligibleYears,
          eligibilityText: o.eligibilityText ?? "",
          stipendText: o.stipendText ?? "",
          descriptionMd: o.descriptionMd,
          tags: o.tags,
        }}
      />
    </>
  );
}
