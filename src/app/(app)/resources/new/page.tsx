import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { ResourceForm } from "@/features/resources/resource-form";
import { can } from "@/server/authz/access";
import { requireViewer } from "@/server/authz/viewer";
import { getSettings } from "@/server/data/settings";

export const metadata: Metadata = { title: "Suggest a resource" };

export default function NewResourcePage() {
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader
        eyebrow={
          <Link href="/resources" className="hover:text-fg">
            ← Resources
          </Link>
        }
        title="Suggest a resource"
        description="A paper, course, video or tool that actually helped you."
      />
      <Suspense fallback={<DetailSkeleton />}>
        <Content />
      </Suspense>
    </div>
  );
}

async function Content() {
  const viewer = await requireViewer();
  if (!can(viewer, "resource.suggest")) return <NotForYou who="AIMS members who can suggest resources" />;
  const { resourceTopics } = await getSettings();
  return <ResourceForm mode="create" topics={resourceTopics} autoPublish={can(viewer, "resource.review")} />;
}
