import { Bell, ChevronRight, Settings } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ADMIN_NAV, SECONDARY_NAV, visible } from "@/components/shell/nav-config";
import { NavIcon } from "@/components/shell/nav-icon";
import { TierChip } from "@/components/shared/tier-chip";
import { Avatar } from "@/components/ui/avatar";
import { ListSkeleton } from "@/components/ui/skeleton";
import { SignOutButton } from "@/features/people/sign-out-button";
import { yearLabel } from "@/lib/tiers";
import { clientPermissions, requireViewer } from "@/server/authz/viewer";

export const metadata: Metadata = { title: "Me" };

/** The phone's "Me" tab: your profile plus everything that doesn't fit in the bottom bar. */
export default function MePage() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} />}>
      <MeContent />
    </Suspense>
  );
}

async function MeContent() {
  const viewer = await requireViewer();
  const perms = new Set<string>(clientPermissions(viewer));
  const items = [
    ...SECONDARY_NAV.filter((i) => visible(i, perms)),
    ...(visible(ADMIN_NAV, perms) ? [ADMIN_NAV] : []),
  ];
  const row = "flex min-h-14 items-center gap-3 px-4 text-sm font-medium hover:bg-surface-sunken";
  return (
    <div className="flex flex-col gap-6">
      <Link
        href={`/people/${viewer.memberId}`}
        className="flex items-center gap-4 rounded-xl border border-border bg-surface p-4 hover:border-border-strong"
      >
        <Avatar name={viewer.name} src={viewer.avatarUrl} size="lg" honorable={viewer.tier === "honorable"} />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="truncate font-display text-xl font-semibold">{viewer.name}</span>
          <span className="flex items-center gap-2 text-sm text-fg-subtle">
            <TierChip tier={viewer.tier} />
            {yearLabel(viewer.yearOfStudy)}
          </span>
        </span>
        <ChevronRight className="size-5 text-fg-subtle" aria-hidden />
      </Link>
      <nav
        aria-label="More"
        className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface"
      >
        {items.map((i) => (
          <Link key={i.href} href={i.href} className={row}>
            <NavIcon name={i.icon} className="size-5 text-fg-subtle" />
            <span className="flex-1">{i.label}</span>
            <ChevronRight className="size-4 text-fg-subtle" aria-hidden />
          </Link>
        ))}
      </nav>
      <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
        <Link href="/notifications" className={row}>
          <Bell className="size-5 text-fg-subtle" aria-hidden />
          <span className="flex-1">Notifications</span>
          <ChevronRight className="size-4 text-fg-subtle" aria-hidden />
        </Link>
        <Link href="/settings" className={row}>
          <Settings className="size-5 text-fg-subtle" aria-hidden />
          <span className="flex-1">Settings</span>
          <ChevronRight className="size-4 text-fg-subtle" aria-hidden />
        </Link>
        <SignOutButton />
      </div>
    </div>
  );
}
