import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { NotForYou } from "@/components/shared/not-for-you";
import { TierChip } from "@/components/shared/tier-chip";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardSection } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { SectionHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { AdminHeader } from "@/features/admin/admin-header";
import {
  EmailsEditor,
  MemberDetailsForm,
  MemberStatusControl,
  TechAdminToggle,
  TierOverrideForm,
} from "@/features/admin/member-forms";
import { GrantRoleForm, RevokeGrantButton } from "@/features/admin/role-forms";
import { formatUntil, untilInputValue } from "@/features/admin/options";
import { formatDate, formatDateTime, timeAgo } from "@/lib/dates";
import { TIER_LABELS } from "@/lib/tiers";
import { can, canAny, requireViewer } from "@/server/authz/viewer";
import { nextRolloverDate } from "@/server/authz/tier";
import { getAdminMember, listRoleDefinitions } from "@/server/data/admin";
import { getSettings } from "@/server/data/settings";

export const metadata: Metadata = { title: "Member" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function AdminMemberPage(props: PageProps<"/admin/members/[id]">) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <MemberContent params={props.params} />
    </Suspense>
  );
}

async function MemberContent({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  if (!canAny(viewer, ["members.manage", "tier.override", "techadmin.manage"]))
    return <NotForYou who="tech admins" />;
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const m = await getAdminMember(viewer, id);
  if (!m) notFound();

  const manage = can(viewer, "members.manage");
  const canGrant = can(viewer, "roles.grant");
  const [roles, settings] = await Promise.all([
    canGrant ? listRoleDefinitions(viewer) : Promise.resolve([]),
    getSettings(),
  ]);
  const now = new Date();
  const isSelf = m.id === viewer.memberId;
  const grantable = roles.filter((r) => r.canGrant && !m.roles.some((h) => h.key === r.key));

  return (
    <>
      <AdminHeader
        back={{ href: "/admin/members", label: "Members" }}
        title={
          <span className="flex items-center gap-3">
            <Avatar name={m.name} src={m.avatarUrl} size="md" />
            <span className="min-w-0 truncate">{m.name}</span>
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-2">
            <TierChip tier={m.tier} title={m.title} />
            {m.status === "inactive" ? (
              <Chip tone="danger">Deactivated</Chip>
            ) : m.status === "alumni" ? (
              <Chip>Alumni</Chip>
            ) : null}
            {m.isTechAdmin ? <Chip tone="warning">Tech admin</Chip> : null}
            {m.overrideActive ? <Chip tone="outline">Tier override</Chip> : null}
          </span>
        }
        actions={
          <Button asChild variant="secondary">
            <Link href={`/people/${m.id}`}>View profile</Link>
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-6">
          {manage ? (
            <Section title="Details">
              <MemberDetailsForm member={m} />
            </Section>
          ) : null}

          {manage ? (
            <Section
              title="Emails"
              hint="They can sign in with any of these Google accounts. Digests go to the primary one."
            >
              <EmailsEditor memberId={m.id} emails={m.emails} />
            </Section>
          ) : null}

          <Section
            title="Roles"
            hint={m.roles.length ? undefined : "No specific roles. Their tier decides what they can do."}
          >
            {m.roles.length ? (
              <ul className="-mx-1 mb-4 divide-y divide-border">
                {m.roles.map((r) => (
                  <li key={r.grantId} className="flex min-h-12 items-center gap-3 px-1 py-2">
                    <span className="min-w-0 flex-1">
                      <Link href={`/admin/roles/${r.key}`} className="text-sm font-medium hover:underline">
                        {r.label}
                      </Link>
                      <span className="block text-sm text-fg-subtle">
                        {r.expiresAt ? `Until ${formatUntil(r.expiresAt)}` : "No end date"}
                        {r.grantedByName ? ` · from ${r.grantedByName}` : ""}
                      </span>
                    </span>
                    {roles.find((x) => x.key === r.key)?.canGrant ? (
                      <RevokeGrantButton grantId={r.grantId} who={m.name} role={r.label} />
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
            {canGrant && grantable.length && m.status !== "inactive" ? (
              <details className="group rounded-lg border border-border">
                <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium text-accent-ink">
                  Grant a role
                </summary>
                <div className="border-t border-border p-3">
                  <GrantRoleForm
                    memberId={m.id}
                    roles={grantable.map((r) => ({ key: r.key, label: r.label }))}
                    rolloverDate={formatDate(nextRolloverDate(now, settings.rollover))}
                  />
                </div>
              </details>
            ) : null}
          </Section>

          {can(viewer, "tier.override") ? (
            <Section
              title="Tier override"
              hint={
                m.overrideActive
                  ? `Overridden to ${TIER_LABELS[m.tierOverride!]}${m.tierOverrideReason ? `: ${m.tierOverrideReason}` : ""}.`
                  : m.tierOverride
                    ? "The last override has ended."
                    : "For lateral entries, year gaps or acting council. Their grad year decides otherwise."
              }
            >
              <TierOverrideForm
                memberId={m.id}
                derivedTier={m.derivedTier}
                current={{
                  tier: m.overrideActive ? m.tierOverride : null,
                  reason: m.overrideActive ? m.tierOverrideReason : null,
                  until:
                    m.overrideActive && m.tierOverrideUntil ? untilInputValue(m.tierOverrideUntil) : null,
                }}
              />
            </Section>
          ) : null}

          {m.history.length ? (
            <Section title="Recent changes">
              <ul className="flex flex-col gap-2 text-sm">
                {m.history.map((h) => (
                  <li key={h.id} className="flex flex-wrap justify-between gap-x-3">
                    <span>
                      <code className="text-fg">{h.action}</code>{" "}
                      <span className="text-fg-muted">by {h.actorName ?? "the system"}</span>
                    </span>
                    <time className="text-fg-subtle" dateTime={h.createdAt.toISOString()}>
                      {formatDateTime(h.createdAt)}
                    </time>
                  </li>
                ))}
              </ul>
              <Link
                href={`/admin/audit?entity=member&target=${m.id}`}
                className="mt-3 inline-block text-sm font-medium text-accent-ink hover:underline"
              >
                Full audit log
              </Link>
            </Section>
          ) : null}
        </div>

        <aside className="flex flex-col gap-6">
          <Card>
            <CardSection>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                <dt className="text-fg-subtle">Last seen</dt>
                <dd>{m.lastSeenAt ? timeAgo(m.lastSeenAt, now) : "Never signed in"}</dd>
                <dt className="text-fg-subtle">Google logins</dt>
                <dd className="tabular">{m.logins}</dd>
                <dt className="text-fg-subtle">Signed in on</dt>
                <dd className="tabular">
                  {m.activeSessions} {m.activeSessions === 1 ? "device" : "devices"}
                </dd>
                <dt className="text-fg-subtle">Profile</dt>
                <dd>{m.onboarded ? "Set up" : "Not set up yet"}</dd>
                <dt className="text-fg-subtle">Added</dt>
                <dd>{formatDate(m.createdAt)}</dd>
              </dl>
            </CardSection>
          </Card>

          {manage || can(viewer, "techadmin.manage") ? (
            <Card>
              <CardSection className="flex flex-col gap-4">
                <h2 className="text-base font-semibold">Access</h2>
                {manage ? (
                  <div className="flex flex-col gap-2">
                    <p className="text-sm text-fg-muted">
                      {m.status === "inactive"
                        ? "Deactivated: they can't sign in. Their history stays."
                        : "Deactivating signs them out everywhere at once."}
                    </p>
                    <div>
                      <MemberStatusControl memberId={m.id} name={m.name} status={m.status} isSelf={isSelf} />
                    </div>
                    {isSelf ? (
                      <p className="text-sm text-fg-subtle">You can&apos;t deactivate yourself.</p>
                    ) : null}
                  </div>
                ) : null}
                {can(viewer, "techadmin.manage") && m.status !== "inactive" ? (
                  <div className="flex flex-col gap-2 border-t border-border pt-4">
                    <p className="text-sm text-fg-muted">
                      {m.isTechAdmin
                        ? "Tech admin: can do everything."
                        : "Tech admins can do everything here."}
                    </p>
                    <div>
                      <TechAdminToggle memberId={m.id} name={m.name} value={m.isTechAdmin} isSelf={isSelf} />
                    </div>
                  </div>
                ) : null}
              </CardSection>
            </Card>
          ) : null}
        </aside>
      </div>
    </>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section>
      <SectionHeader title={title} className="mb-1" />
      {hint ? <p className="mb-3 text-sm text-pretty text-fg-muted">{hint}</p> : <div className="mb-3" />}
      {children}
    </section>
  );
}
