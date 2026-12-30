import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { AdminHeader } from "@/features/admin/admin-header";
import { HandoverChecklist } from "@/features/admin/handover-checklist";
import { formatDate } from "@/lib/dates";
import { can, requireViewer } from "@/server/authz/viewer";
import { getHandoverState } from "@/server/data/admin";

export const metadata: Metadata = { title: "Handover" };

export default function HandoverPage() {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <HandoverContent />
    </Suspense>
  );
}

async function HandoverContent() {
  const viewer = await requireViewer();
  if (!can(viewer, "techadmin.manage")) return <NotForYou who="tech admins" />;
  const state = await getHandoverState(viewer);
  return (
    <div className="max-w-2xl">
      <AdminHeader
        title="Handover"
        description={
          <>
            Passing the tech admin role on each year (docs/04 §6). Current tech admins:{" "}
            {state.techAdmins.length ? state.techAdmins.map((a) => a.name).join(", ") : "none"}.{" "}
            <Link href="/admin/tech-admins" className="font-medium text-accent-ink hover:underline">
              Manage
            </Link>
          </>
        }
      />
      {state.lastRecorded ? (
        <p className="mb-4 text-sm text-fg-subtle">
          Last recorded {formatDate(state.lastRecorded.at)}
          {state.lastRecorded.byName ? ` by ${state.lastRecorded.byName}` : ""}.
        </p>
      ) : null}
      <HandoverChecklist items={state.items} version={state.lastRecorded?.at.toISOString() ?? "never"} />
    </div>
  );
}
