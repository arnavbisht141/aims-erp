import type { Metadata } from "next";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { ContentForm } from "@/features/content/content-form";
import { str, type SP } from "@/lib/search-params";
import { can } from "@/server/authz/access";
import { requireViewer } from "@/server/authz/viewer";
import { getContentFormOptions } from "@/server/data/content";

export const metadata: Metadata = { title: "Add content" };

export default function NewContentPage(props: PageProps<"/content/new">) {
  return (
    <>
      <PageHeader
        title="Add to the content calendar"
        description="Start with a working title. Dates and details can wait."
      />
      <Suspense fallback={<DetailSkeleton />}>
        <Content searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function Content({ searchParams }: { searchParams: Promise<SP> }) {
  const viewer = await requireViewer();
  if (!can(viewer, "content.manage")) return <NotForYou who="reel managers and council" />;
  const sp = await searchParams;
  const options = await getContentFormOptions(viewer);
  const date = str(sp, "date");
  const event = str(sp, "event");
  return (
    <ContentForm
      people={options.members}
      events={options.events}
      projects={options.projects}
      viewerId={viewer.memberId}
      defaults={{
        plannedFor: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date}T18:00` : undefined,
        eventId: event && options.events.some((e) => e.id === event) ? event : undefined,
      }}
    />
  );
}
