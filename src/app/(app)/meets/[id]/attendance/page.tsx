import { ChevronRight, Hand, History } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { PageHeader, SectionHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { ImportStart } from "@/features/meets/import-start";
import { SOURCE_LABELS } from "@/features/meets/labels";
import { formatDateTime, timeAgo } from "@/lib/dates";
import { can, requireViewer } from "@/server/authz/viewer";
import { listImportsForMeet } from "@/server/data/attendance";
import { getMeet } from "@/server/data/meets";

export const metadata: Metadata = { title: "Take attendance" };

export default function AttendanceHubPage(props: PageProps<"/meets/[id]/attendance">) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <Hub params={props.params} />
    </Suspense>
  );
}

async function Hub({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  if (!can(viewer, "attendance.record")) return <NotForYou who="attendance managers and council" />;
  const now = new Date();
  const meet = await getMeet(viewer, id, now);
  if (!meet) notFound();
  if (meet.status === "cancelled")
    return <NotForYou title="This meet was cancelled" who="meets that happened" />;
  const imports = await listImportsForMeet(viewer, id);

  return (
    <>
      <PageHeader
        eyebrow={
          <Link href={`/meets/${meet.id}`} className="hover:underline">
            {meet.title}
          </Link>
        }
        title={meet.status === "completed" ? "Attendance" : "Take attendance"}
        description={
          meet.status === "completed"
            ? "Attendance is in. Importing again shows what would change first, and never overwrites hand-marked records without asking."
            : "Import the list and review the matches, or mark people by hand. Nothing is saved until you commit."
        }
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="p-4 sm:p-6">
          <SectionHeader title="Import a list" />
          <ImportStart meetId={meet.id} online={meet.mode !== "offline"} />
        </Card>
        <div className="flex flex-col gap-6">
          <Link
            href={`/meets/${meet.id}/attendance/manual`}
            className="flex items-center gap-4 rounded-xl border border-border bg-surface p-4 hover:border-border-strong"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-ink">
              <Hand className="size-5" aria-hidden />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-medium">Mark by hand</span>
              <span className="text-sm text-fg-subtle">For small meets: tap through the list.</span>
            </span>
            <ChevronRight className="size-4 text-fg-subtle" aria-hidden />
          </Link>
          {imports.length ? (
            <section>
              <SectionHeader title="Earlier imports" />
              <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
                {imports.map((i) => (
                  <li key={i.id}>
                    <Link
                      href={`/meets/${meet.id}/attendance/import/${i.id}`}
                      className="flex min-h-14 items-center gap-3 px-4 py-2 hover:bg-surface-sunken"
                    >
                      <History className="size-4 shrink-0 text-fg-subtle" aria-hidden />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm font-medium">
                          {i.fileName ?? SOURCE_LABELS[i.source] ?? i.source}
                        </span>
                        <span className="truncate text-sm text-fg-subtle" title={formatDateTime(i.createdAt)}>
                          {i.createdByName ?? "Someone"} · {timeAgo(i.createdAt, now)}
                        </span>
                      </span>
                      <Chip
                        tone={
                          i.status === "draft" ? "warning" : i.status === "committed" ? "success" : "neutral"
                        }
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
      </div>
    </>
  );
}
