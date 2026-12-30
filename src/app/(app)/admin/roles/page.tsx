import { KeyRound, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { ListGroup, ListRow } from "@/components/ui/list-row";
import { ListSkeleton } from "@/components/ui/skeleton";
import { AdminHeader } from "@/features/admin/admin-header";
import { can, canAny, requireViewer } from "@/server/authz/viewer";
import { listRoleDefinitions } from "@/server/data/admin";

export const metadata: Metadata = { title: "Roles" };

export default function RolesPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} />}>
      <RolesContent />
    </Suspense>
  );
}

async function RolesContent() {
  const viewer = await requireViewer();
  if (!canAny(viewer, ["roles.grant", "roles.define"])) return <NotForYou who="the council" />;
  const roles = await listRoleDefinitions(viewer);
  const canDefine = can(viewer, "roles.define");

  return (
    <div className="max-w-3xl">
      <AdminHeader
        title="Roles"
        description="A role adds specific powers on top of someone's tier, until it ends. You can only create, grant or revoke roles whose powers you hold yourself."
        actions={
          canDefine ? (
            <Button asChild>
              <Link href="/admin/roles/new">
                <Plus aria-hidden />
                New role
              </Link>
            </Button>
          ) : null
        }
      />
      {roles.length === 0 ? (
        <EmptyState
          icon={KeyRound}
          title="No roles yet"
          body="Create one for a job that needs specific powers, like taking attendance."
        />
      ) : (
        <ListGroup>
          {roles.map((r) => (
            <ListRow
              key={r.key}
              href={`/admin/roles/${r.key}`}
              title={r.label}
              meta={`${r.holders} ${r.holders === 1 ? "holder" : "holders"} · ${r.permissions.length} ${r.permissions.length === 1 ? "permission" : "permissions"}${r.description ? ` · ${r.description}` : ""}`}
              trailing={
                r.hasAdminOnly ? (
                  <Chip tone="warning">Tech admin only</Chip>
                ) : !r.canGrant ? (
                  <Chip tone="outline" className="hidden sm:inline-flex">
                    View only
                  </Chip>
                ) : null
              }
            />
          ))}
        </ListGroup>
      )}
    </div>
  );
}
