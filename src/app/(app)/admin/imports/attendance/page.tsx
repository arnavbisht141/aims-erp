import { History } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { PageHeader, SectionHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { MigrationStart } from "@/features/meets/import-start";
import { timeAgo } from "@/lib/dates";
import { can, requireViewer } from "@/server/authz/viewer";
import { listMigrationImports } from "@/server/data/attendance";

export const metadata: Metadata = { title: "Import past attendance" };

/** Tech-admin CSV import of past attendance [D-033] (docs/modules/02 §6). */
export default function PastAttendancePage() {
  return (
    <>
      <PageHeader
        eyebrow={
          <Link href="/admin" className="hover:underline">
            Admin
          </Link>
        }
        title="Import past attendance"
        description="Bring the old Google Sheet in. Rows are matched by email or roll number, reviewed, then saved as historical meets."
      />
      <Suspense fallback={<DetailSkeleton />}>
        <Content />
      </Suspense>
    </>
  );
}

async function Content() {
  const viewer = await requireViewer();
  if (!can(viewer, "data.import")) return <NotForYou who="the tech admin" />;
  const imports = await listMigrationImports(viewer);
  const now = new Date();
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Card className="p-4 sm:p-6">
        <MigrationStart />
      </Card>
      {imports.length ? (
        <section>
          <SectionHeader title="Earlier imports" />
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
            {imports.map((i) => (
              <li key={i.id}>
                <Link
                  href={`/admin/imports/attendance/${i.id}`}
                  className="flex min-h-14 items-center gap-3 px-4 py-2 hover:bg-surface-sunken"
                >
                  <History className="size-4 shrink-0 text-fg-subtle" aria-hidden />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium">{i.fileName ?? "Pasted CSV"}</span>
                    <span className="text-sm text-fg-subtle">{timeAgo(i.createdAt, now)}</span>
                  </span>
                  <Chip
                    tone={i.status === "draft" ? "warning" : i.status === "committed" ? "success" : "neutral"}
                  >
                    {i.status === "draft"
                      ? "In review"
                      : i.status === "committed"
                        ? "Committed"
                        : "Discarded"}
                  </Chip>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
