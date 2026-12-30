import Image from "next/image";
import { hashBucket, initials } from "@/lib/format";
import { cn } from "@/lib/utils";

const TINTS = [
  "bg-[#f3e3dc] text-[#7a2e19] dark:bg-[#3a2219] dark:text-[#f2b9a5]",
  "bg-[#dfeee9] text-[#0f5249] dark:bg-[#15302b] dark:text-[#9fdccf]",
  "bg-[#e4e8f5] text-[#283f86] dark:bg-[#1b2440] dark:text-[#b4c4f5]",
  "bg-[#f1ead9] text-[#6b4b0d] dark:bg-[#302612] dark:text-[#e9cf95]",
  "bg-[#ebe4ef] text-[#55306b] dark:bg-[#2a1f30] dark:text-[#d6bce6]",
  "bg-[#e7e5e2] text-[#3d3935] dark:bg-[#292624] dark:text-[#d6d1cb]",
];

const SIZES = {
  xs: "size-6 text-[10px]",
  sm: "size-8 text-xs",
  md: "size-10 text-sm",
  lg: "size-14 text-lg",
  xl: "size-24 text-3xl",
} as const;
const PX = { xs: 24, sm: 32, md: 40, lg: 56, xl: 96 } as const;

/**
 * Google photo, or initials on a deterministic tint. Honorable members get a gold ring: the
 * most-respected tier should feel earned (docs/08 §4).
 */
export function Avatar({
  name,
  src,
  size = "md",
  honorable,
  className,
}: {
  name: string;
  src?: string | null;
  size?: keyof typeof SIZES;
  honorable?: boolean;
  className?: string;
}) {
  const ring = honorable ? "ring-2 ring-tier-honorable-ring ring-offset-2 ring-offset-surface" : "";
  if (src) {
    return (
      <Image
        src={src}
        alt=""
        width={PX[size]}
        height={PX[size]}
        className={cn("shrink-0 rounded-full object-cover", SIZES[size], ring, className)}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-semibold select-none",
        SIZES[size],
        TINTS[hashBucket(name, TINTS.length)],
        ring,
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

export function AvatarStack({
  people,
  max = 4,
  size = "sm",
}: {
  people: { id: string; name: string; avatarUrl?: string | null }[];
  max?: number;
  size?: "xs" | "sm";
}) {
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <span className="flex items-center">
      {shown.map((p, i) => (
        <span key={p.id} className={cn("rounded-full ring-2 ring-surface", i > 0 && "-ml-2")} title={p.name}>
          <Avatar name={p.name} src={p.avatarUrl} size={size} />
        </span>
      ))}
      {extra > 0 ? (
        <span
          className={cn(
            "-ml-2 inline-flex items-center justify-center rounded-full bg-surface-sunken font-medium text-fg-muted ring-2 ring-surface",
            size === "xs" ? "size-6 text-[10px]" : "size-8 text-xs",
          )}
        >
          +{extra}
        </span>
      ) : null}
    </span>
  );
}
