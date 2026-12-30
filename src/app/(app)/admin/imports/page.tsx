import { CalendarCheck, FolderKanban, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { SectionHeader } from "@/components/ui/page-header";
import { ListSkeleton } from "@/components/ui/skeleton";
import { AdminHeader } from "@/features/admin/admin-header";
import { formatDateTime } from "@/lib/dates";
import { can, requireViewer } from "@/server/authz/viewer";
import { listMemberImports } from "@/server/data/admin";

export const metadata: Metadata = { title: "Imports" };

const KINDS = [
  {
    href: "/admin/members/import",
    icon: Users,
    title: "Members",
    body: "The roster as a CSV: names, emails, grad years. Matches people by email, never duplicates.",
    needs: "members.manage",
  },
  {
    href: "/admin/imports/attendance",
    icon: CalendarCheck,
    title: "Past attendance",
    body: "Old attendance sheets and meeting exports, matched to members.",
    needs: "data.import",
  },
  {
    href: "/admin/imports/projects",
    icon: FolderKanban,
    title: "Ongoing projects",
    body: "Projects already running before the app, with their teams.",
    needs: "data.import",
  },
] as const;

export default function ImportsPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={3} />}>
      <ImportsContent />
    </Suspense>
  );
}

async function ImportsContent() {
  const viewer = await requireViewer();
  if (!can(viewer, "data.import") && !can(viewer, "members.manage")) return <NotForYou who="tech admins" />;
  const kinds = KINDS.filter((k) => can(viewer, k.needs));
  const runs = await listMemberImports(viewer);

  return (
    <div className="max-w-3xl">
      <AdminHeader
        title="Imports"
        description="Bring in what AIMS already has. Every import shows a preview first and is logged with who ran it."
      />
      <ul className="mb-10 flex flex-col gap-3">
        {kinds.map((k) => (
          <li key={k.href}>
            <Link
              href={k.href}
              className="flex min-h-20 items-start gap-3 rounded-xl border border-border bg-surface p-4 transition-colors hover:border-border-strong hover:bg-surface-sunken"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-sunken text-fg-muted">
                <k.icon className="size-5" aria-hidden />
              </span>
              <span className="flex flex-col gap-1">
                <span className="font-medium">{k.title}</span>
                <span className="text-sm text-fg-muted">{k.body}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <section>
        <SectionHeader title="Recent member imports" />
        {runs.length === 0 ? (
          <p className="text-sm text-fg-muted">None yet.</p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
            {runs.map((r) => (
              <li key={r.id} className="px-4 py-3">
                <p className="text-sm font-medium">
                  {r.summary.create} added, {r.summary.update} updated
                  {r.summary.error ? `, ${r.summary.error} skipped` : ""}
                </p>
                <p className="text-sm text-fg-subtle">
                  {r.fileName ? `${r.fileName} · ` : ""}
                  {formatDateTime(r.createdAt)}
                  {r.byName ? ` · ${r.byName}` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
