import {
  BadgeCheck,
  Briefcase,
  BriefcaseBusiness,
  CalendarDays,
  CircleX,
  Code,
  Compass,
  FlaskConical,
  GraduationCap,
  Hourglass,
  Landmark,
  Send,
  Trophy,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import type { StatusDef } from "@/components/ui/status";
import {
  APPLICATION_LABELS,
  LOCATION_LABELS,
  TEAM_TYPES,
  type ApplicationStatus,
  type LocationKind,
  type OpportunityType,
} from "@/lib/schemas/opportunities";
import { cn } from "@/lib/utils";

/** One Lucide icon per type, always on the same neutral tile (docs/08 §5: one icon set, one style). */
export const TYPE_ICONS: Record<OpportunityType, LucideIcon> = {
  internship: Briefcase,
  hackathon: Code,
  research: FlaskConical,
  fellowship: Landmark,
  competition: Trophy,
  job: BriefcaseBusiness,
  scholarship: GraduationCap,
  event: CalendarDays,
  other: Compass,
};

export function TypeTile({ type, className }: { type: OpportunityType; className?: string }) {
  const Icon = TYPE_ICONS[type];
  return (
    <span
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-sunken text-fg-muted",
        className,
      )}
    >
      <Icon className="size-5" aria-hidden />
    </span>
  );
}

/** "Selected" reads as "Won or placed" for hackathons and competitions. */
export function applicationLabel(status: ApplicationStatus, type: OpportunityType): string {
  if (status === "selected" && TEAM_TYPES.includes(type)) return "Won or placed";
  return APPLICATION_LABELS[status];
}

const STATUS_STYLE: Record<ApplicationStatus, Omit<StatusDef, "label">> = {
  applied: { tone: "info", icon: Send },
  shortlisted: { tone: "warning", icon: Hourglass },
  selected: { tone: "success", icon: BadgeCheck },
  rejected: { tone: "neutral", icon: CircleX },
  withdrawn: { tone: "neutral", icon: Undo2 },
};

export function applicationStatusDef(status: ApplicationStatus, type: OpportunityType): StatusDef {
  return { ...STATUS_STYLE[status], label: applicationLabel(status, type) };
}

export function locationLine(kind: LocationKind, text: string | null): string {
  if (kind === "remote") return LOCATION_LABELS.remote;
  if (kind === "onsite") return text || LOCATION_LABELS.onsite;
  return text ? `Hybrid · ${text}` : LOCATION_LABELS.hybrid;
}

const ORDINAL = ["", "1st", "2nd", "3rd", "4th"];

/** [] → "Everyone", [2] → "2nd years", [2,3] → "2nd and 3rd years", [1,2,3] → "1st–3rd years". */
export function yearsLine(years: readonly number[]): string {
  if (years.length === 0) return "Everyone";
  const sorted = [...years].sort((a, b) => a - b);
  const names = sorted.map((y) => ORDINAL[y] ?? `${y}th`);
  const contiguous = sorted.every((y, i) => i === 0 || y === sorted[i - 1]! + 1);
  if (sorted.length === 1) return `${names[0]} years`;
  if (contiguous && sorted.length > 2) return `${names[0]}–${names[names.length - 1]} years`;
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]} years`;
}
