import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { OpportunityForm } from "@/features/opportunities/opportunity-form";
import { istDateString } from "@/lib/dates";
import { can } from "@/server/authz/access";
import { requireViewer } from "@/server/authz/viewer";
import { listOpportunityTagSuggestions } from "@/server/data/opportunities";

export const metadata: Metadata = { title: "Post an opportunity" };

export default function NewOpportunityPage() {
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader
        eyebrow={
          <Link href="/opportunities" className="hover:text-fg">
            ← Opportunities
          </Link>
        }
        title="Post an opportunity"
        description="Anyone in AIMS can post. It goes live straight away, and moderators keep an eye on things."
      />
      <Suspense fallback={<DetailSkeleton />}>
        <Content />
      </Suspense>
    </div>
  );
}

async function Content() {
  const viewer = await requireViewer();
  if (!can(viewer, "opportunity.post")) return <NotForYou who="AIMS members who can post opportunities" />;
  const tags = await listOpportunityTagSuggestions(viewer);
  return <OpportunityForm mode="create" tagSuggestions={tags} today={istDateString(new Date())} />;
}
