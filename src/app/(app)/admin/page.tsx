import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { Chip } from "@/components/ui/chip";
import { PageHeader } from "@/components/ui/page-header";
import { ListSkeleton } from "@/components/ui/skeleton";
import { AdminIcon } from "@/features/admin/admin-icon";
import { ADMIN_SECTIONS } from "@/features/admin/sections";
import { canAny, requireViewer } from "@/server/authz/viewer";
import { getAdminIndexCounts } from "@/server/data/admin";

export const metadata: Metadata = { title: "Admin" };

export default function AdminPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} />}>
      <AdminIndex />
    </Suspense>
  );
}

/** Only the sections this viewer can open are listed. Each page still checks on the server. */
async function AdminIndex() {
  const viewer = await requireViewer();
  const sections = ADMIN_SECTIONS.filter((s) => canAny(viewer, s.anyOf));
  if (!sections.length) return <NotForYou who="the council and tech admins" />;
  const counts = await getAdminIndexCounts(viewer);
  const badge = (key: string) => {
    if (key === "access" && counts.access) return <Chip tone="accent">{counts.access} waiting</Chip>;
    if (key === "roles" && counts.roles) return <Chip tone="warning">{counts.roles} ending soon</Chip>;
    return null;
  };

  return (
    <>
      <PageHeader
        title="Admin"
        description={
          viewer.isTechAdmin
            ? "You're a tech admin, so everything is here."
            : "The parts of running AIMS your roles cover."
        }
      />
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {sections.map((s) => (
          <li key={s.key}>
            <Link
              href={s.href}
              className="flex h-full min-h-20 items-start gap-3 rounded-xl border border-border bg-surface p-4 transition-colors hover:border-border-strong hover:bg-surface-sunken"
            >
              <AdminIcon name={s.icon} />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{s.label}</span>
                  {badge(s.key)}
                </span>
                <span className="text-sm text-pretty text-fg-muted">{s.description}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
