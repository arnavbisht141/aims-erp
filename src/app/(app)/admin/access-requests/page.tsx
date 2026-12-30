import { Inbox } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionHeader } from "@/components/ui/page-header";
import { ListSkeleton } from "@/components/ui/skeleton";
import { AccessRequestActions } from "@/features/admin/access-request-actions";
import { AdminHeader } from "@/features/admin/admin-header";
import { formatDate, timeAgo } from "@/lib/dates";
import { can, requireViewer } from "@/server/authz/viewer";
import { listAccessRequests } from "@/server/data/admin";

export const metadata: Metadata = { title: "Access requests" };

export default function AccessRequestsPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={4} />}>
      <RequestsContent />
    </Suspense>
  );
}

async function RequestsContent() {
  const viewer = await requireViewer();
  if (!can(viewer, "members.manage")) return <NotForYou who="tech admins" />;
  const { pending, decided } = await listAccessRequests(viewer);
  const now = new Date();

  return (
    <div className="max-w-3xl">
      <AdminHeader
        title="Access requests"
        description="People who signed in with an email that isn't on the list. Approving adds them as a member with that email."
      />
      <section className="mb-10">
        <SectionHeader title="Waiting" count={pending.length} />
        {pending.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="No one waiting"
            body="When someone asks to join from the sign-in page, they'll show up here."
          />
        ) : (
          <ul className="flex flex-col gap-3">
            {pending.map((r) => (
              <li key={r.id} className="rounded-xl border border-border bg-surface p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <p className="font-medium">{r.name}</p>
                  <time className="text-sm text-fg-subtle" dateTime={r.createdAt.toISOString()}>
                    {timeAgo(r.createdAt, now)}
                  </time>
                </div>
                <p className="text-sm break-all text-fg-muted">{r.email}</p>
                <p className="mt-1 text-sm text-fg-subtle">
                  {r.gradYear ? `Says class of ${r.gradYear}` : "No grad year given"}
                </p>
                {r.message ? (
                  <blockquote className="mt-3 border-l-2 border-border-strong pl-3 text-sm text-pretty text-fg-muted">
                    {r.message}
                  </blockquote>
                ) : null}
                <div className="mt-4">
                  <AccessRequestActions id={r.id} name={r.name} gradYear={r.gradYear} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {decided.length ? (
        <section>
          <SectionHeader title="Recently decided" />
          <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
            {decided.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{r.name}</span>
                  <span className="block truncate text-sm text-fg-subtle">{r.email}</span>
                </span>
                <span className="flex items-center gap-2 text-sm text-fg-subtle">
                  <Chip tone={r.status === "approved" ? "success" : "neutral"}>
                    {r.status === "approved" ? "Approved" : "Declined"}
                  </Chip>
                  {r.decidedAt ? formatDate(r.decidedAt) : null}
                  {r.decidedByName ? ` by ${r.decidedByName}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
