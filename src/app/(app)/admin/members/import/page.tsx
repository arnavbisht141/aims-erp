import type { Metadata } from "next";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { AdminHeader } from "@/features/admin/admin-header";
import { ImportMembers } from "@/features/admin/import-members";
import { can, requireViewer } from "@/server/authz/viewer";

export const metadata: Metadata = { title: "Import members" };

export default function ImportMembersPage() {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <ImportContent />
    </Suspense>
  );
}

async function ImportContent() {
  const viewer = await requireViewer();
  if (!can(viewer, "members.manage")) return <NotForYou who="tech admins" />;
  return (
    <div className="max-w-3xl">
      <AdminHeader
        back={{ href: "/admin/members", label: "Members" }}
        title="Import members"
        description="Check the file first: you'll see every new member, every change and every problem before anything is saved."
      />
      <ImportMembers />
    </div>
  );
}
