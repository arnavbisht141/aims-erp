import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { ContentForm } from "@/features/content/content-form";
import { requireViewer } from "@/server/authz/viewer";
import { getContentFormOptions, getContentForEdit } from "@/server/data/content";

export const metadata: Metadata = { title: "Edit content" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function EditContentPage(props: PageProps<"/content/[id]/edit">) {
  return (
    <>
      <PageHeader title="Edit content" />
      <Suspense fallback={<DetailSkeleton />}>
        <Content params={props.params} />
      </Suspense>
    </>
  );
}

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const data = await getContentForEdit(viewer, id);
  if (!data) notFound();
  if (!data.canEdit) return <NotForYou who="the owner and reel managers" />;
  const options = await getContentFormOptions(viewer);
  // People already on the item stay pickable even if they've since graduated.
  const known = new Set(options.members.map((m) => m.id));
  const people = [...options.members, ...data.item.people.filter((p) => !known.has(p.id))];
  return (
    <ContentForm
      item={data.item}
      people={people}
      events={options.events}
      projects={options.projects}
      viewerId={viewer.memberId}
    />
  );
}
