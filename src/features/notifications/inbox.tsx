"use client";
import {
  AtSign,
  Award,
  Bell,
  Briefcase,
  CalendarCheck,
  CalendarDays,
  CheckCheck,
  FolderKanban,
  Handshake,
  KeyRound,
  ListTodo,
  Megaphone,
  Shield,
  Vote,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { safeNextPath } from "@/lib/safe-redirect";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";
import { markAllNotificationsRead, markNotificationRead } from "@/server/actions/notifications";
import type { NotificationCategory } from "@/server/services/notification-types";

export type InboxRow = {
  id: string;
  title: string;
  body: string | null;
  link: string | null;
  unread: boolean;
  /** Preformatted on the server ("5m ago"), so server and client agree. */
  time: string;
  iso: string;
  category: NotificationCategory | null;
  actor: { name: string; avatarUrl: string | null } | null;
};

const ICONS: Record<NotificationCategory, LucideIcon> = {
  tasks: ListTodo,
  projects: FolderKanban,
  meets: CalendarDays,
  attendance: CalendarCheck,
  opportunities: Briefcase,
  collab: Handshake,
  announcements: Megaphone,
  polls: Vote,
  mentions: AtSign,
  badges: Award,
  roles: KeyRound,
  admin: Shield,
};

/**
 * Tapping an item opens its link and marks it read in the background; the dot clears at once
 * (optimistic) so the list never feels laggy. Items without a link just get marked read.
 */
export function InboxList({ items, label }: { items: InboxRow[]; label: string }) {
  const { run } = useAction(markNotificationRead);
  const [read, setRead] = useState<ReadonlySet<string>>(new Set());

  function markRead(id: string) {
    setRead((cur) => new Set(cur).add(id));
    void run({ id });
  }

  return (
    <ul
      aria-label={label}
      className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface"
    >
      {items.map((n) => {
        const unread = n.unread && !read.has(n.id);
        const href = n.link ? safeNextPath(n.link, "") : "";
        const body = <ItemBody n={n} unread={unread} />;
        const cls = cn(
          "flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-sunken",
          unread && "bg-accent-soft/40",
        );
        return (
          <li key={n.id}>
            {href ? (
              <Link href={href} className={cls} onClick={() => unread && markRead(n.id)}>
                {body}
              </Link>
            ) : unread ? (
              <button type="button" className={cls} onClick={() => markRead(n.id)}>
                {body}
              </button>
            ) : (
              <div className={cls}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function ItemBody({ n, unread }: { n: InboxRow; unread: boolean }) {
  const Icon = n.category ? ICONS[n.category] : Bell;
  return (
    <>
      <span className="relative mt-0.5 shrink-0">
        {n.actor ? (
          <Avatar name={n.actor.name} src={n.actor.avatarUrl} size="md" />
        ) : (
          <span className="flex size-10 items-center justify-center rounded-full bg-surface-sunken text-fg-muted">
            <Icon className="size-5" aria-hidden />
          </span>
        )}
        {n.actor ? (
          <span className="absolute -right-1 -bottom-1 flex size-5 items-center justify-center rounded-full bg-surface text-fg-muted ring-2 ring-surface">
            <Icon className="size-3" aria-hidden />
          </span>
        ) : null}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={cn("text-sm text-pretty", unread ? "font-semibold text-fg" : "text-fg-muted")}>
          {unread ? <span className="sr-only">Unread: </span> : null}
          {n.title}
        </span>
        {n.body ? <span className="line-clamp-2 text-sm text-fg-subtle">{n.body}</span> : null}
        <time className="text-xs text-fg-subtle" dateTime={n.iso}>
          {n.time}
        </time>
      </span>
      {unread ? <span aria-hidden className="mt-2 size-2.5 shrink-0 rounded-full bg-accent" /> : null}
    </>
  );
}

export function MarkAllReadButton() {
  const { run, pending } = useAction(markAllNotificationsRead);
  return (
    <Button
      variant="secondary"
      size="sm"
      disabled={pending}
      onClick={() => void run({}, { success: "All caught up." })}
    >
      <CheckCheck aria-hidden />
      Mark all read
    </Button>
  );
}
