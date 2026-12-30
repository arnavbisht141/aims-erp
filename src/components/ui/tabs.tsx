import Link from "next/link";
import { cn } from "@/lib/utils";

export type TabItem = { href: string; label: string; count?: number; active: boolean };

/** URL-driven tabs: server-rendered, shareable, and back-button friendly. */
export function LinkTabs({
  items,
  className,
  label,
}: {
  items: TabItem[];
  className?: string;
  label: string;
}) {
  return (
    <nav aria-label={label} className={cn("-mx-4 mb-4 overflow-x-auto px-4 sm:mx-0 sm:px-0", className)}>
      <ul className="flex min-w-max gap-1 border-b border-border">
        {items.map((t) => (
          <li key={t.href}>
            <Link
              href={t.href}
              aria-current={t.active ? "page" : undefined}
              className={cn(
                "relative flex h-11 items-center gap-2 px-3 text-sm font-medium text-fg-muted transition-colors hover:text-fg",
                t.active &&
                  "text-fg after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-full after:bg-accent",
              )}
            >
              {t.label}
              {typeof t.count === "number" ? (
                <span className="tabular rounded-full bg-surface-sunken px-1.5 text-xs text-fg-muted">
                  {t.count}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
