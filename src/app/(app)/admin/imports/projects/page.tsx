import type { Metadata } from "next";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { IMPORT_TEMPLATE } from "@/features/projects/import-parse";
import { ProjectImportForm } from "@/features/projects/import-form";
import { can } from "@/server/authz/access";
import { requireViewer } from "@/server/authz/viewer";

export const metadata: Metadata = { title: "Import projects" };

/** Launch migration of ongoing projects and teams [D-033]. Tech admin only (data.import). */
export default function ImportProjectsPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <Suspense fallback={<DetailSkeleton />}>
        <ImportContent />
      </Suspense>
    </div>
  );
}

async function ImportContent() {
  const viewer = await requireViewer();
  if (!can(viewer, "data.import")) return <NotForYou who="the tech admin" />;
  return (
    <>
      <PageHeader
        title="Import projects"
        description="Bring ongoing projects and teams over from the old sheets. Paste the CSV, check the rows, then import."
      />
      <ProjectImportForm template={IMPORT_TEMPLATE} />
    </>
  );
}
