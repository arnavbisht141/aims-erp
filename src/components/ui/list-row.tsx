import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** Compact mobile row: leading visual, title + meta, trailing slot. Whole row is the tap target. */
export function ListRow({
  href,
  leading,
  title,
  meta,
  trailing,
  className,
  chevron = true,
}: {
  href?: string;
  leading?: ReactNode;
  title: ReactNode;
  meta?: ReactNode;
  trailing?: ReactNode;
  className?: string;
  chevron?: boolean;
}) {
  const body = (
    <>
      {leading ? <span className="shrink-0">{leading}</span> : null}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-sm font-medium text-fg">{title}</span>
        {meta ? <span className="truncate text-sm text-fg-subtle">{meta}</span> : null}
      </span>
      {trailing ? <span className="shrink-0">{trailing}</span> : null}
      {href && chevron ? <ChevronRight className="size-4 shrink-0 text-fg-subtle" aria-hidden /> : null}
    </>
  );
  const cls = cn("flex min-h-16 items-center gap-3 px-4 py-3", className);
  return href ? (
    <Link href={href} className={cn(cls, "transition-colors hover:bg-surface-sunken")}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function ListGroup({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface",
        className,
      )}
    >
      {children}
    </div>
  );
}
