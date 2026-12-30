import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { ResourceForm } from "@/features/resources/resource-form";
import { can } from "@/server/authz/access";
import { requireViewer } from "@/server/authz/viewer";
import { canViewResourceById, getEditableResource } from "@/server/data/resources";
import { getSettings } from "@/server/data/settings";

export const metadata: Metadata = { title: "Edit resource" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function EditResourcePage(props: PageProps<"/resources/[id]/edit">) {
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
  const r = await getEditableResource(viewer, id);
  if (!r) {
    if (!(await canViewResourceById(viewer, id))) notFound();
    return (
      <NotForYou
        who="the person who suggested it (while it's pending) and reviewers"
        title="You can't edit this one"
      />
    );
  }
  const { resourceTopics } = await getSettings();
  return (
    <>
      <PageHeader
        eyebrow={
          <Link href={`/resources/${r.id}`} className="hover:text-fg">
            ← Back to the resource
          </Link>
        }
        title="Edit resource"
      />
      <ResourceForm
        mode="edit"
        id={r.id}
        topics={resourceTopics}
        autoPublish={can(viewer, "resource.review")}
        initial={{
          url: r.url,
          title: r.title,
          type: r.type,
          topic: r.topic,
          description: r.description,
          note: r.note ?? "",
        }}
      />
    </>
  );
}
