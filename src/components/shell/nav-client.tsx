"use client";
import { Bell, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { ADMIN_NAV, CREATE_ACTIONS, PRIMARY_NAV, SECONDARY_NAV, isActive, visible } from "./nav-config";
import { NavIcon } from "./nav-icon";

export type ShellProps = {
  name: string;
  avatarUrl: string | null;
  honorable: boolean;
  permissions: string[];
  unread: number;
  openTasks: number;
};

/** Desktop sidebar: all sections, collapsible into groups. Hidden under lg. */
export function Sidebar({ name, avatarUrl, honorable, permissions, openTasks }: ShellProps) {
  const pathname = usePathname();
  const perms = new Set(permissions);
  const link = (href: string, label: string, icon: string, badge?: number) => (
    <Link
      key={href}
      href={href}
      aria-current={isActive(pathname, href) ? "page" : undefined}
      className={cn(
        "flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium text-fg-muted transition-colors hover:bg-surface-sunken hover:text-fg",
        isActive(pathname, href) && "bg-surface text-fg shadow-[inset_0_0_0_1px_var(--border)]",
      )}
    >
      <NavIcon name={icon} className="size-[18px]" />
      <span className="flex-1">{label}</span>
      {badge ? (
        <span className="tabular rounded-full bg-accent-soft px-1.5 text-xs text-accent-ink">{badge}</span>
      ) : null}
    </Link>
  );
  return (
    <aside className="sticky top-0 hidden h-dvh flex-col border-r border-border bg-bg px-3 py-4 lg:flex">
      <Link href="/" className="mb-6 flex items-center gap-2 px-3">
        <Logo />
      </Link>
      <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5 overflow-y-auto">
        {PRIMARY_NAV.map((i) => link(i.href, i.label, i.icon))}
        <div className="my-3 h-px bg-border" />
        {SECONDARY_NAV.filter((i) => visible(i, perms)).map((i) =>
          link(i.href, i.label, i.icon, i.href === "/tasks" ? openTasks : undefined),
        )}
        {visible(ADMIN_NAV, perms) ? (
          <>
            <div className="my-3 h-px bg-border" />
            {link(ADMIN_NAV.href, ADMIN_NAV.label, ADMIN_NAV.icon)}
          </>
        ) : null}
      </nav>
      <Link href="/me" className="mt-4 flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-surface-sunken">
        <Avatar name={name} src={avatarUrl} size="sm" honorable={honorable} />
        <span className="truncate text-sm font-medium">{name}</span>
      </Link>
    </aside>
  );
}

/** Mobile bottom bar: Home · Meets · Projects · Opportunities · Me (docs/08 §6). */
export function BottomNav({ name, avatarUrl, honorable }: ShellProps) {
  const pathname = usePathname();
  const meActive = [
    "/me",
    "/people",
    "/resources",
    "/learning",
    "/tasks",
    "/polls",
    "/announcements",
    "/events",
    "/content",
    "/settings",
    "/admin",
    "/collab",
    "/notifications",
  ].some((p) => isActive(pathname, p));
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-[backdrop-filter]:bg-surface/85 lg:hidden"
    >
      <ul className="mx-auto grid h-16 max-w-lg grid-cols-5">
        {PRIMARY_NAV.map((i) => {
          const active = isActive(pathname, i.href);
          return (
            <li key={i.href}>
              <Link
                href={i.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-full flex-col items-center justify-center gap-1 text-[11px] font-medium text-fg-subtle",
                  active && "text-fg",
                )}
              >
                <NavIcon name={i.icon} className={cn("size-[22px]", active && "text-accent")} />
                {i.label === "Opportunities" ? "Opps" : i.label}
              </Link>
            </li>
          );
        })}
        <li>
          <Link
            href="/me"
            aria-current={meActive ? "page" : undefined}
            className={cn(
              "flex h-full flex-col items-center justify-center gap-1 text-[11px] font-medium text-fg-subtle",
              meActive && "text-fg",
            )}
          >
            <Avatar
              name={name}
              src={avatarUrl}
              size="xs"
              honorable={honorable}
              className={cn(meActive && "ring-2 ring-accent")}
            />
            Me
          </Link>
        </li>
      </ul>
    </nav>
  );
}

export function TopBarActions({ permissions, unread }: Pick<ShellProps, "permissions" | "unread">) {
  const [open, setOpen] = useState(false);
  const perms = new Set(permissions);
  const actions = CREATE_ACTIONS.filter((a) => visible(a, perms));
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex size-11 items-center justify-center rounded-lg text-fg-muted hover:bg-surface-sunken hover:text-fg"
        aria-label="Create"
      >
        <Plus className="size-[22px]" />
      </button>
      <Link
        href="/notifications"
        className="relative flex size-11 items-center justify-center rounded-lg text-fg-muted hover:bg-surface-sunken hover:text-fg"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
      >
        <Bell className="size-[22px]" />
        {unread > 0 ? (
          <span className="tabular absolute top-1.5 right-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-[11px] font-semibold text-accent-fg">
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
      </Link>
      <Sheet open={open} onOpenChange={setOpen} title="Create">
        <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
          {actions.map((a) => (
            <li key={a.href}>
              <Link
                href={a.href}
                onClick={() => setOpen(false)}
                className="flex items-center gap-3 rounded-xl p-3 transition-colors hover:bg-surface-sunken"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-ink">
                  <NavIcon name={a.icon} className="size-5" />
                </span>
                <span className="flex flex-col">
                  <span className="text-sm font-medium">{a.label}</span>
                  <span className="text-sm text-fg-subtle">{a.description}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Sheet>
    </div>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight",
        className,
      )}
    >
      <svg viewBox="0 0 64 64" className="size-7" aria-hidden>
        <rect width="64" height="64" rx="14" className="fill-fg" />
        <path d="M18 46 30 16h4l12 30h-6.2l-2.6-6.8H26.8L24.2 46zm10.6-12h6.8L32 25z" className="fill-bg" />
        <circle cx="47" cy="17" r="5" className="fill-accent" />
      </svg>
      AIMS
    </span>
  );
}
