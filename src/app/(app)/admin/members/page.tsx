import { Upload, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FilterChip, FilterRow, ResultCount, withParam } from "@/components/shared/filter-link";
import { NotForYou } from "@/components/shared/not-for-you";
import { SearchInput } from "@/components/shared/search-input";
import { TierChip } from "@/components/shared/tier-chip";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { ListGroup, ListRow } from "@/components/ui/list-row";
import { ListSkeleton } from "@/components/ui/skeleton";
import { AdminHeader } from "@/features/admin/admin-header";
import { AddMemberButton } from "@/features/admin/member-forms";
import { timeAgo } from "@/lib/dates";
import { oneOf, str, type SP } from "@/lib/search-params";
import { can, requireViewer } from "@/server/authz/viewer";
import { listAdminMembers, type AdminMemberRow } from "@/server/data/admin";

export const metadata: Metadata = { title: "Members" };

const STATUSES = ["active", "alumni", "inactive"] as const;
const STATUS_LABEL: Record<(typeof STATUSES)[number], string> = {
  active: "Current",
  alumni: "Alumni",
  inactive: "Deactivated",
};

export default function AdminMembersPage(props: PageProps<"/admin/members">) {
  return (
    <Suspense fallback={<ListSkeleton rows={8} />}>
      <MembersContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function MembersContent({ searchParams }: { searchParams: Promise<SP> }) {
  const viewer = await requireViewer();
  if (!can(viewer, "members.manage")) return <NotForYou who="tech admins" />;
  const sp = await searchParams;
  const q = str(sp, "q");
  const status = oneOf(sp, "status", STATUSES);
  const rows = await listAdminMembers(viewer, { q, status });
  const now = new Date();

  return (
    <>
      <AdminHeader
        title="Members and allowlist"
        description="Everyone on this list can sign in with Google using any of their emails."
        actions={
          <>
            <Button asChild variant="secondary">
              <Link href="/admin/members/import">
                <Upload aria-hidden />
                Import CSV
              </Link>
            </Button>
            <AddMemberButton />
          </>
        }
      />
      <SearchInput placeholder="Search name, email or roll no." className="mb-3" />
      <FilterRow className="mb-4">
        <FilterChip href={withParam("/admin/members", sp, "status", null)} active={!status}>
          Everyone
        </FilterChip>
        {STATUSES.map((s) => (
          <FilterChip
            key={s}
            href={withParam("/admin/members", sp, "status", status === s ? null : s)}
            active={status === s}
          >
            {STATUS_LABEL[s]}
          </FilterChip>
        ))}
      </FilterRow>
      <ResultCount
        count={rows.length}
        noun={["member", "members"]}
        clearHref={q || status ? "/admin/members" : null}
      />
      {rows.length === 0 ? (
        <EmptyState
          icon={Users}
          title={q || status ? "Nobody matches that" : "Nobody on the list yet"}
          body={
            q || status
              ? "Try another name or email."
              : "Add people one by one, or import last year's roster as a CSV."
          }
          action={q || status ? undefined : <AddMemberButton />}
        />
      ) : (
        <ListGroup>
          {rows.map((m) => (
            <MemberRow key={m.id} m={m} now={now} />
          ))}
        </ListGroup>
      )}
    </>
  );
}

function MemberRow({ m, now }: { m: AdminMemberRow; now: Date }) {
  const meta = [
    m.email ?? "No email",
    m.emailCount > 1 ? `+${m.emailCount - 1}` : null,
    `Class of ${m.gradYear}`,
    m.lastSeenAt ? `seen ${timeAgo(m.lastSeenAt, now)}` : "never signed in",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <ListRow
      href={`/admin/members/${m.id}`}
      leading={<Avatar name={m.name} src={m.avatarUrl} size="sm" />}
      title={m.name}
      meta={meta}
      trailing={
        <span className="flex items-center gap-1.5">
          {m.status === "inactive" ? (
            <Chip tone="danger">Deactivated</Chip>
          ) : (
            <span className="hidden sm:inline-flex">
              <TierChip tier={m.tier} />
            </span>
          )}
          {m.isTechAdmin ? <Chip tone="warning">Tech admin</Chip> : null}
          {m.hasOverride ? (
            <Chip tone="outline" className="hidden sm:inline-flex">
              Override
            </Chip>
          ) : null}
        </span>
      }
    />
  );
}
