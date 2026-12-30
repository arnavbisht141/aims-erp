import { Award } from "lucide-react";
import { TIER_LABELS, type Tier } from "@/lib/tiers";
import { cn } from "@/lib/utils";

const STYLES: Record<Tier, string> = {
  member: "bg-tier-member-soft text-tier-member",
  core: "bg-tier-core-soft text-tier-core",
  council: "bg-tier-council-soft text-tier-council",
  honorable: "bg-tier-honorable-soft text-tier-honorable ring-1 ring-tier-honorable-ring/50",
};

/** Tier colours are used only here and on avatar rings (docs/08 §4). */
export function TierChip({
  tier,
  title,
  className,
}: {
  tier: Tier;
  title?: string | null;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-xs font-semibold whitespace-nowrap",
        STYLES[tier],
        className,
      )}
    >
      {tier === "honorable" ? <Award className="size-3.5" aria-hidden /> : null}
      {title || TIER_LABELS[tier]}
    </span>
  );
}
