import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { Card, CardSection } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { SectionHeader } from "@/components/ui/page-header";
import { ListSkeleton } from "@/components/ui/skeleton";
import { AdminHeader } from "@/features/admin/admin-header";
import { AwardBadgeForm } from "@/features/admin/award-badge-form";
import { toMemberOptions } from "@/features/admin/options";
import { formatDate } from "@/lib/dates";
import { can, canAny, requireViewer } from "@/server/authz/viewer";
import { listBadgesForAdmin } from "@/server/data/admin";
import { listMemberOptions } from "@/server/data/people";

export const metadata: Metadata = { title: "Badges" };

export default function AdminBadgesPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} />}>
      <BadgesContent />
    </Suspense>
  );
}

async function BadgesContent() {
  const viewer = await requireViewer();
  if (!canAny(viewer, ["badge.award", "badge.manage_catalog"])) return <NotForYou who="the council" />;
  const canAward = can(viewer, "badge.award");
  const [{ catalog, recent }, people] = await Promise.all([
    listBadgesForAdmin(viewer),
    canAward && can(viewer, "people.view") ? listMemberOptions(viewer) : Promise.resolve([]),
  ]);
  const manual = catalog.filter((b) => b.kind === "manual" && b.isActive);
  const auto = catalog.filter((b) => b.kind === "auto");

  return (
    <div className="max-w-3xl">
      <AdminHeader
        title="Badges"
        description="Most badges are earned automatically each night. Shout-outs are the exception: the council gives them, with a line about why."
      />

      {canAward ? (
        <Card className="mb-8">
          <CardSection>
            <h2 className="mb-4 text-base font-semibold">Give a shout-out</h2>
            <AwardBadgeForm
              members={toMemberOptions(people.filter((p) => p.id !== viewer.memberId))}
              badges={manual.map((b) => ({ key: b.key, name: b.name }))}
              canCreate={can(viewer, "badge.manage_catalog")}
            />
          </CardSection>
        </Card>
      ) : null}

      {recent.length ? (
        <section className="mb-8">
          <SectionHeader title="Recent shout-outs" />
          <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
            {recent.map((r) => (
              <li key={r.id} className="px-4 py-3">
                <p className="text-sm">
                  <Link href={`/people/${r.memberId}`} className="font-medium hover:underline">
                    {r.memberName}
                  </Link>{" "}
                  <span className="text-fg-muted">got</span>{" "}
                  <span className="font-medium">{r.badgeName}</span>
                </p>
                {r.message ? <p className="mt-0.5 text-sm text-pretty text-fg-muted">“{r.message}”</p> : null}
                <p className="mt-0.5 text-xs text-fg-subtle">
                  {formatDate(r.awardedAt)}
                  {r.awardedByName ? ` · from ${r.awardedByName}` : ""}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <SectionHeader title="Catalogue" count={catalog.length} />
        <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
          {[...auto, ...catalog.filter((b) => b.kind === "manual")].map((b) => (
            <li key={b.key} className="flex items-start gap-3 px-4 py-3">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{b.name}</span>
                <span className="block text-sm text-fg-muted">{b.description}</span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <Chip tone={b.kind === "auto" ? "neutral" : "accent"}>
                  {b.kind === "auto" ? "Automatic" : "Shout-out"}
                </Chip>
                <span className="tabular text-xs text-fg-subtle">
                  {b.holders} {b.holders === 1 ? "holder" : "holders"}
                </span>
                {!b.isActive ? <Chip tone="outline">Retired</Chip> : null}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
