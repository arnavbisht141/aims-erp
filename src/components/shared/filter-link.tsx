import Link from "next/link";
import { cn } from "@/lib/utils";

/** Build a URL by toggling/setting one search param while keeping the others. */
export function withParam(
  pathname: string,
  current: Record<string, string | string[] | undefined>,
  key: string,
  value: string | null,
): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(current)) {
    if (k === key || v === undefined) continue;
    for (const item of Array.isArray(v) ? v : [v]) sp.append(k, item);
  }
  if (value !== null && value !== "") sp.set(key, value);
  const s = sp.toString();
  return s ? `${pathname}?${s}` : pathname;
}

/** A filter chip that is just a link: works without JS and keeps the URL as the source of truth. */
export function FilterChip({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-pressed={active}
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors",
        active
          ? "border-fg bg-fg text-bg"
          : "border-border bg-surface text-fg-muted hover:border-border-strong hover:text-fg",
      )}
    >
      {children}
    </Link>
  );
}

export function FilterRow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0", className)}>
      {children}
    </div>
  );
}

export function ResultCount({
  count,
  noun,
  clearHref,
}: {
  count: number;
  noun: [string, string];
  clearHref?: string | null;
}) {
  return (
    <div className="mb-3 flex items-center justify-between text-sm text-fg-subtle" aria-live="polite">
      <span className="tabular">
        {count} {count === 1 ? noun[0] : noun[1]}
      </span>
      {clearHref ? (
        <Link href={clearHref} scroll={false} className="font-medium text-accent-ink hover:underline">
          Clear filters
        </Link>
      ) : null}
    </div>
  );
}
