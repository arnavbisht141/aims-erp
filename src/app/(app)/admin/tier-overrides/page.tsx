import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { TierChip } from "@/components/shared/tier-chip";
import { Avatar } from "@/components/ui/avatar";
import { Card, CardSection } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { SectionHeader } from "@/components/ui/page-header";
import { ListSkeleton } from "@/components/ui/skeleton";
import { AdminHeader } from "@/features/admin/admin-header";
import { TierOverrideForm } from "@/features/admin/member-forms";
import { formatUntil, toMemberOptions } from "@/features/admin/options";
import { TIER_LABELS } from "@/lib/tiers";
import { can, requireViewer } from "@/server/authz/viewer";
import { listTierOverrides } from "@/server/data/admin";
import { listMemberOptions } from "@/server/data/people";

export const metadata: Metadata = { title: "Tier overrides" };

export default function TierOverridesPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={4} />}>
      <OverridesContent />
    </Suspense>
  );
}

async function OverridesContent() {
  const viewer = await requireViewer();
  if (!can(viewer, "tier.override")) return <NotForYou who="tech admins" />;
  const [rows, people] = await Promise.all([
    listTierOverrides(viewer),
    can(viewer, "people.view") ? listMemberOptions(viewer) : Promise.resolve([]),
  ]);
  const active = rows.filter((r) => !r.expired);
  const ended = rows.filter((r) => r.expired);

  return (
    <div className="max-w-3xl">
      <AdminHeader
        title="Tier overrides"
        description="Tier comes from grad year. Override it for lateral entries, year gaps or an acting council member. Every change is audited."
      />
      <section className="mb-8">
        <SectionHeader title="In effect" count={active.length} />
        {active.length ? (
          <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
            {active.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/admin/members/${r.id}`}
                  className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-surface-sunken"
                >
                  <Avatar name={r.name} src={r.avatarUrl} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{r.name}</span>
                    <span className="block truncate text-sm text-fg-subtle">
                      {r.reason ?? "No reason given"}
                      {r.until ? ` · until ${formatUntil(r.until)}` : ""}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <TierChip tier={r.override} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-fg-muted">No overrides. Everyone&apos;s tier follows their grad year.</p>
        )}
      </section>

      <Card className="mb-8">
        <CardSection>
          <h2 className="mb-4 text-base font-semibold">Set an override</h2>
          <TierOverrideForm options={toMemberOptions(people)} />
        </CardSection>
      </Card>

      {ended.length ? (
        <section>
          <SectionHeader title="Ended" />
          <p className="mb-3 text-sm text-fg-muted">
            These ran out, so the tier follows grad year again. Open one to clear it for good.
          </p>
          <ul className="flex flex-col gap-1.5 text-sm">
            {ended.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-3">
                <Link href={`/admin/members/${r.id}`} className="font-medium hover:underline">
                  {r.name}
                </Link>
                <span className="flex items-center gap-2 text-fg-subtle">
                  <Chip tone="outline">was {TIER_LABELS[r.override]}</Chip>
                  {r.until ? `ended ${formatUntil(r.until)}` : null}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
