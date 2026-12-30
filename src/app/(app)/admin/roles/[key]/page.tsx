import { Pencil } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardSection } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { SectionHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { AdminHeader } from "@/features/admin/admin-header";
import { formatUntil, toMemberOptions } from "@/features/admin/options";
import { GrantRoleForm, RevokeGrantButton, permissionLabel } from "@/features/admin/role-forms";
import { formatDate } from "@/lib/dates";
import { can, canAny, requireViewer } from "@/server/authz/viewer";
import { ADMIN_ONLY } from "@/server/authz/permissions";
import { getRoleDefinition } from "@/server/data/admin";
import { listMemberOptions } from "@/server/data/people";

export const metadata: Metadata = { title: "Role" };

export default function RolePage(props: PageProps<"/admin/roles/[key]">) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <RoleContent params={props.params} />
    </Suspense>
  );
}

async function RoleContent({ params }: { params: Promise<{ key: string }> }) {
  const viewer = await requireViewer();
  if (!canAny(viewer, ["roles.grant", "roles.define"])) return <NotForYou who="the council" />;
  const { key } = await params;
  const role = await getRoleDefinition(viewer, decodeURIComponent(key));
  if (!role) notFound();
  const holderIds = new Set(role.holderList.map((h) => h.memberId));
  const options =
    role.canGrant && can(viewer, "people.view")
      ? toMemberOptions((await listMemberOptions(viewer)).filter((m) => !holderIds.has(m.id)))
      : [];

  return (
    <div className="max-w-3xl">
      <AdminHeader
        back={{ href: "/admin/roles", label: "Roles" }}
        title={role.label}
        description={role.description || undefined}
        actions={
          role.canEdit ? (
            <Button asChild variant="secondary">
              <Link href={`/admin/roles/${role.key}/edit`}>
                <Pencil aria-hidden />
                Edit
              </Link>
            </Button>
          ) : null
        }
      />
      {!role.canGrant ? (
        <p className="mb-6 rounded-lg bg-surface-sunken px-4 py-3 text-sm text-fg-muted">
          {role.hasAdminOnly
            ? "This role has tech-admin-only powers, so only a tech admin can grant or revoke it."
            : "This role has powers you don't hold, so you can see it but not grant or revoke it."}
        </p>
      ) : null}

      <section className="mb-8">
        <SectionHeader title="Holders" count={role.holderList.length} />
        {role.holderList.length ? (
          <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
            {role.holderList.map((h) => (
              <li key={h.grantId} className="flex min-h-16 items-center gap-3 px-4 py-2">
                <Avatar name={h.name} src={h.avatarUrl} size="sm" />
                <span className="min-w-0 flex-1">
                  <Link
                    href={`/people/${h.memberId}`}
                    className="block truncate text-sm font-medium hover:underline"
                  >
                    {h.name}
                  </Link>
                  <span className="block truncate text-sm text-fg-subtle">
                    {h.expiresAt ? `Until ${formatUntil(h.expiresAt)}` : "No end date"}
                    {h.grantedByName ? ` · from ${h.grantedByName}` : ""}
                  </span>
                </span>
                {role.canGrant ? (
                  <RevokeGrantButton grantId={h.grantId} who={h.name} role={role.label} />
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-fg-muted">Nobody holds this role right now.</p>
        )}
      </section>

      {role.canGrant ? (
        <section className="mb-8">
          <Card>
            <CardSection>
              <h2 className="mb-4 text-base font-semibold">Grant to someone</h2>
              <GrantRoleForm
                roleKey={role.key}
                members={options}
                rolloverDate={formatDate(role.defaultExpiry)}
              />
            </CardSection>
          </Card>
        </section>
      ) : null}

      <section className="mb-8">
        <SectionHeader title="What it allows" count={role.permissions.length} />
        <ul className="flex flex-wrap gap-2">
          {role.permissions.map((p) => (
            <li key={p}>
              <Chip tone={ADMIN_ONLY.includes(p) ? "warning" : "neutral"} title={p}>
                {permissionLabel(p)}
              </Chip>
            </li>
          ))}
        </ul>
      </section>

      {role.ended.length ? (
        <section>
          <SectionHeader title="Past holders" />
          <ul className="flex flex-col gap-1.5 text-sm">
            {role.ended.map((e) => (
              <li key={e.grantId} className="flex flex-wrap justify-between gap-x-3">
                <span>{e.name}</span>
                <span className="text-fg-subtle">
                  {e.reason === "expired" ? "Ended" : "Revoked"} {formatDate(e.endedAt)}
                  {e.byName ? ` by ${e.byName}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
