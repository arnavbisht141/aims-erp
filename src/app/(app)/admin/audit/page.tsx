import { ScrollText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { withParam } from "@/components/shared/filter-link";
import { NotForYou } from "@/components/shared/not-for-you";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { ListSkeleton } from "@/components/ui/skeleton";
import { AdminHeader } from "@/features/admin/admin-header";
import { JsonDiff } from "@/features/admin/json-diff";
import { formatDateTime } from "@/lib/dates";
import { str, type SP } from "@/lib/search-params";
import { can, requireViewer } from "@/server/authz/viewer";
import { listAuditLog, type AuditRow } from "@/server/data/admin";

export const metadata: Metadata = { title: "Audit log" };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export default function AuditPage(props: PageProps<"/admin/audit">) {
  return (
    <Suspense fallback={<ListSkeleton rows={8} />}>
      <AuditContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function AuditContent({ searchParams }: { searchParams: Promise<SP> }) {
  const viewer = await requireViewer();
  if (!can(viewer, "audit.view")) return <NotForYou who="the council" />;
  const sp = await searchParams;
  const filters = {
    actor: str(sp, "actor"),
    action: str(sp, "action"),
    entity: str(sp, "entity"),
    target: str(sp, "target"),
    from: DATE.test(str(sp, "from") ?? "") ? str(sp, "from") : undefined,
    to: DATE.test(str(sp, "to") ?? "") ? str(sp, "to") : undefined,
    page: Math.max(1, Number(str(sp, "page") ?? 1) || 1),
  };
  const log = await listAuditLog(viewer, filters);
  const filtered = Boolean(
    filters.actor || filters.action || filters.entity || filters.target || filters.from || filters.to,
  );
  const canAdminMembers = can(viewer, "members.manage");

  return (
    <>
      <AdminHeader
        title="Audit log"
        description="Every sensitive change: who did it, to what, and what it was before. Entries can't be edited or deleted."
      />

      <form
        method="get"
        className="mb-6 grid grid-cols-1 gap-3 rounded-xl border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        <Field label="Who" htmlFor="f-actor">
          <Select id="f-actor" name="actor" defaultValue={filters.actor ?? ""}>
            <option value="">Anyone</option>
            <option value="system">The system (cron)</option>
            {log.actors.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Action" htmlFor="f-action">
          <Select id="f-action" name="action" defaultValue={filters.action ?? ""}>
            <option value="">Any action</option>
            {log.actions.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Target" htmlFor="f-entity">
          <Select id="f-entity" name="entity" defaultValue={filters.entity ?? ""}>
            <option value="">Anything</option>
            {log.entityTypes.map((e) => (
              <option key={e} value={e}>
                {e.replace(/_/g, " ")}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="From" htmlFor="f-from">
          <Input id="f-from" name="from" type="date" defaultValue={filters.from ?? ""} />
        </Field>
        <Field label="To" htmlFor="f-to">
          <Input id="f-to" name="to" type="date" defaultValue={filters.to ?? ""} />
        </Field>
        {filters.target ? <input type="hidden" name="target" value={filters.target} /> : null}
        <div className="flex items-end gap-2">
          <Button type="submit">Filter</Button>
          {filtered ? (
            <Button asChild variant="ghost">
              <Link href="/admin/audit">Clear</Link>
            </Button>
          ) : null}
        </div>
      </form>

      {filters.target ? (
        <p className="mb-3 text-sm text-fg-muted">
          Showing one {filters.entity ?? "item"}&apos;s history.{" "}
          <Link
            href={withParam("/admin/audit", sp, "target", null)}
            className="font-medium text-accent-ink hover:underline"
          >
            Show everything
          </Link>
        </p>
      ) : null}

      {log.rows.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title={filtered ? "Nothing matches" : "Nothing logged yet"}
          body={filtered ? "Try a wider date range or fewer filters." : undefined}
        />
      ) : (
        <ol className="divide-y divide-border rounded-xl border border-border bg-surface">
          {log.rows.map((r) => (
            <AuditEntry key={r.id} row={r} memberBase={canAdminMembers ? "/admin/members" : "/people"} />
          ))}
        </ol>
      )}

      {log.page > 1 || log.hasMore ? (
        <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-2">
          {log.page > 1 ? (
            <Button asChild variant="secondary">
              <Link
                href={withParam("/admin/audit", sp, "page", log.page === 2 ? null : String(log.page - 1))}
              >
                Newer
              </Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="tabular text-sm text-fg-subtle">Page {log.page}</span>
          {log.hasMore ? (
            <Button asChild variant="secondary">
              <Link href={withParam("/admin/audit", sp, "page", String(log.page + 1))}>Older</Link>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </>
  );
}

function AuditEntry({ row, memberBase }: { row: AuditRow; memberBase: string }) {
  const target =
    row.targetName ??
    (row.entityId
      ? `${row.entityType.replace(/_/g, " ")} ${row.entityId.length > 12 ? `${row.entityId.slice(0, 8)}…` : row.entityId}`
      : row.entityType.replace(/_/g, " "));
  const hasDiff = row.before !== null || row.after !== null;
  return (
    <li>
      <details className="group">
        <summary className="flex min-h-14 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-3 hover:bg-surface-sunken [&::-webkit-details-marker]:hidden">
          <code className="text-sm font-medium text-fg">{row.action}</code>
          <span className="min-w-0 flex-1 truncate text-sm text-fg-muted">
            {row.actorName ?? "The system"} → {target}
          </span>
          <time className="text-sm text-fg-subtle" dateTime={row.createdAt.toISOString()}>
            {formatDateTime(row.createdAt)}
          </time>
        </summary>
        <div className="border-t border-border bg-surface-sunken/50 px-4 py-3">
          {hasDiff ? (
            <JsonDiff before={row.before} after={row.after} />
          ) : (
            <p className="text-sm text-fg-subtle">No details were recorded.</p>
          )}
          {row.entityType === "member" && row.entityId ? (
            <Link
              href={`${memberBase}/${row.entityId}`}
              className="mt-2 inline-block text-sm font-medium text-accent-ink hover:underline"
            >
              Open {row.targetName ?? "member"}
            </Link>
          ) : null}
        </div>
      </details>
    </li>
  );
}
