import type { Metadata } from "next";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { AdminHeader } from "@/features/admin/admin-header";
import { SettingsEditor } from "@/features/admin/settings-editor";
import { can, requireViewer } from "@/server/authz/viewer";
import { getAdminSettings } from "@/server/data/admin";

export const metadata: Metadata = { title: "Settings" };

export default function AdminSettingsPage() {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <SettingsContent />
    </Suspense>
  );
}

async function SettingsContent() {
  const viewer = await requireViewer();
  if (!can(viewer, "settings.manage")) return <NotForYou who="tech admins" />;
  const { values, updated } = await getAdminSettings(viewer);
  return (
    <div className="max-w-2xl">
      <AdminHeader
        title="Settings"
        description="Society-wide rules. Each change is saved on its own and logged with the old value."
      />
      <SettingsEditor values={values} updated={updated} />
    </div>
  );
}
