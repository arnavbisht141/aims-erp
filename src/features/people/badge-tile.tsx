import { Award, CalendarCheck, Rocket, Sparkles, type LucideIcon } from "lucide-react";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";

const CATEGORY: Record<string, { icon: LucideIcon; className: string }> = {
  attendance: { icon: CalendarCheck, className: "bg-tier-core-soft text-tier-core" },
  contribution: { icon: Rocket, className: "bg-accent-soft text-accent-ink" },
  achievement: { icon: Award, className: "bg-tier-honorable-soft text-tier-honorable" },
  special: { icon: Sparkles, className: "bg-tier-council-soft text-tier-council" },
};

/** The sticker itself: same shape, stroke and palette for every badge so the set looks cohesive. */
export function BadgeSticker({
  category,
  level,
  size = "md",
}: {
  category: string;
  level: number;
  size?: "md" | "lg";
}) {
  const c = CATEGORY[category] ?? CATEGORY.contribution!;
  const Icon = c.icon;
  return (
    <span
      className={cn(
        "relative flex rotate-[-4deg] items-center justify-center",
        size === "lg" ? "size-24 rounded-3xl" : "size-14 rounded-2xl",
        c.className,
      )}
    >
      <Icon className={size === "lg" ? "size-12" : "size-7"} aria-hidden />
      {level ? (
        <span
          className={cn(
            "tabular absolute rotate-[4deg] rounded-full border-2 border-surface bg-fg font-bold text-bg",
            size === "lg"
              ? "-right-3 -bottom-3 px-2.5 py-0.5 text-sm"
              : "-right-2 -bottom-2 px-1.5 text-[11px]",
          )}
        >
          {level}
        </span>
      ) : null}
    </span>
  );
}

export function BadgeTile({
  badge,
}: {
  badge: {
    key: string;
    name: string;
    description: string;
    level: number;
    category: string;
    message: string | null;
    awardedAt: Date;
  };
}) {
  return (
    <div
      className="flex flex-col items-center gap-2 rounded-xl border border-border bg-surface p-4 text-center"
      title={badge.message ?? badge.description}
    >
      <BadgeSticker category={badge.category} level={badge.level} />
      <span className="text-sm leading-tight font-semibold">{badge.name}</span>
      <span className="text-xs text-fg-subtle">{badge.message ?? formatDate(badge.awardedAt)}</span>
    </div>
  );
}
