import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { AdminHeader } from "@/features/admin/admin-header";
import { RoleForm } from "@/features/admin/role-forms";
import { can, clientPermissions, requireViewer } from "@/server/authz/viewer";
import { getRoleDefinition } from "@/server/data/admin";

export const metadata: Metadata = { title: "Edit role" };

export default function EditRolePage(props: PageProps<"/admin/roles/[key]/edit">) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <EditRoleContent params={props.params} />
    </Suspense>
  );
}

async function EditRoleContent({ params }: { params: Promise<{ key: string }> }) {
  const viewer = await requireViewer();
  if (!can(viewer, "roles.define")) return <NotForYou who="the council" />;
  const { key } = await params;
  const role = await getRoleDefinition(viewer, decodeURIComponent(key));
  if (!role) notFound();
  if (!role.canEdit) {
    return (
      <NotForYou
        title="You can't edit this role"
        who="people who hold every power in it (and tech admins, for tech-admin-only powers)"
      />
    );
  }
  return (
    <div className="max-w-2xl">
      <AdminHeader
        back={{ href: `/admin/roles/${role.key}`, label: role.label }}
        title={`Edit ${role.label}`}
      />
      <RoleForm
        mode="update"
        initial={{
          key: role.key,
          label: role.label,
          description: role.description,
          permissions: role.permissions,
        }}
        held={clientPermissions(viewer)}
        isTechAdmin={viewer.isTechAdmin}
      />
    </div>
  );
}
