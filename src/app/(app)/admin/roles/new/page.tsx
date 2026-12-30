import type { Metadata } from "next";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { AdminHeader } from "@/features/admin/admin-header";
import { RoleForm } from "@/features/admin/role-forms";
import { can, clientPermissions, requireViewer } from "@/server/authz/viewer";

export const metadata: Metadata = { title: "New role" };

export default function NewRolePage() {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <NewRoleContent />
    </Suspense>
  );
}

async function NewRoleContent() {
  const viewer = await requireViewer();
  if (!can(viewer, "roles.define")) return <NotForYou who="the council" />;
  return (
    <div className="max-w-2xl">
      <AdminHeader back={{ href: "/admin/roles", label: "Roles" }} title="New role" />
      <RoleForm mode="create" held={clientPermissions(viewer)} isTechAdmin={viewer.isTechAdmin} />
    </div>
  );
}
