import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { Avatar } from "@/components/ui/avatar";
import { Card, CardSection } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { SectionHeader } from "@/components/ui/page-header";
import { ListSkeleton } from "@/components/ui/skeleton";
import { AdminHeader } from "@/features/admin/admin-header";
import { AddTechAdmin, TechAdminToggle } from "@/features/admin/member-forms";
import { toMemberOptions } from "@/features/admin/options";
import { timeAgo } from "@/lib/dates";
import { can, requireViewer } from "@/server/authz/viewer";
import { listTechAdmins } from "@/server/data/admin";
import { listMemberOptions } from "@/server/data/people";

export const metadata: Metadata = { title: "Tech admins" };

export default function TechAdminsPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={3} />}>
      <TechAdminsContent />
    </Suspense>
  );
}

async function TechAdminsContent() {
  const viewer = await requireViewer();
  if (!can(viewer, "techadmin.manage")) return <NotForYou who="tech admins" />;
  const [admins, people] = await Promise.all([
    listTechAdmins(viewer),
    can(viewer, "people.view") ? listMemberOptions(viewer) : Promise.resolve([]),
  ]);
  const adminIds = new Set(admins.map((a) => a.id));
  const activeAdmins = admins.filter((a) => a.status !== "inactive");
  const now = new Date();

  return (
    <div className="max-w-3xl">
      <AdminHeader
        title="Tech admins"
        description="Tech admins can do everything, including this. Keep it to one or two people, and hand over each year with the checklist."
      />
      <section className="mb-8">
        <SectionHeader title="Current" count={activeAdmins.length} />
        <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
          {admins.map((a) => (
            <li key={a.id} className="flex min-h-16 flex-wrap items-center gap-3 px-4 py-3">
              <Avatar name={a.name} src={a.avatarUrl} size="sm" />
              <span className="min-w-0 flex-1">
                <Link
                  href={`/admin/members/${a.id}`}
                  className="block truncate text-sm font-medium hover:underline"
                >
                  {a.name}
                  {a.id === viewer.memberId ? (
                    <span className="font-normal text-fg-subtle"> (you)</span>
                  ) : null}
                </Link>
                <span className="block truncate text-sm text-fg-subtle">
                  {a.email ?? "No email"} ·{" "}
                  {a.lastSeenAt ? `seen ${timeAgo(a.lastSeenAt, now)}` : "never signed in"}
                </span>
              </span>
              {a.status === "inactive" ? (
                <Chip tone="danger">Deactivated</Chip>
              ) : (
                <TechAdminToggle memberId={a.id} name={a.name} value isSelf={a.id === viewer.memberId} />
              )}
            </li>
          ))}
        </ul>
        {activeAdmins.length === 1 ? (
          <p className="mt-3 text-sm text-fg-muted">
            There&apos;s only one tech admin. Add the incoming one before the outgoing one steps down: the app
            won&apos;t let the last one go.
          </p>
        ) : null}
      </section>

      <Card className="mb-6">
        <CardSection>
          <h2 className="mb-1 text-base font-semibold">Add a tech admin</h2>
          <p className="mb-4 text-sm text-fg-muted">
            They get every power at once. It&apos;s in the audit log and they&apos;re notified.
          </p>
          <AddTechAdmin options={toMemberOptions(people.filter((p) => !adminIds.has(p.id)))} />
        </CardSection>
      </Card>

      <p className="text-sm text-fg-muted">
        Handing over?{" "}
        <Link href="/admin/handover" className="font-medium text-accent-ink hover:underline">
          Use the handover checklist
        </Link>
        .
      </p>
    </div>
  );
}
