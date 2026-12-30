import { CircleCheck, CircleMinus, CircleX, Hourglass, ShieldCheck } from "lucide-react";
import type { StatusDef } from "@/components/ui/status";
import type { Audience } from "@/lib/audience";
import { TIER_LABELS, type Tier } from "@/lib/tiers";
import type { AttendanceFlag } from "@/server/services/attendance/stats";

/**
 * The visible attendance flag of D-014: each state has its own icon, colour and words, so status
 * never rides on colour alone (docs/08 §9).
 */
export const FLAG_STATUS: Record<AttendanceFlag, StatusDef> = {
  present: { label: "Present", tone: "success", icon: CircleCheck },
  absent_accepted: { label: "Absent: reason accepted", tone: "info", icon: ShieldCheck },
  absent_pending: { label: "Absent: reason pending", tone: "warning", icon: Hourglass },
  absent_rejected: { label: "Absent: reason rejected", tone: "danger", icon: CircleX },
  absent_none: { label: "Absent: no reason", tone: "neutral", icon: CircleMinus },
};

/** Shorter words for tight spots (grid cells, list trailing chips). */
export const FLAG_SHORT: Record<AttendanceFlag, string> = {
  present: "Present",
  absent_accepted: "Excused",
  absent_pending: "Pending",
  absent_rejected: "Rejected",
  absent_none: "Absent",
};

export const MODE_LABELS = { online: "Online", offline: "In person", hybrid: "Hybrid" } as const;

const ordinal = (n: number) => `${n}${["st", "nd", "rd"][n - 1] ?? "th"}`;

export function describeAudience(
  a: Audience,
  extra: { projectTitle?: string | null; customCount?: number } = {},
): string {
  switch (a.kind) {
    case "all":
      return "Everyone (not alumni)";
    case "tiers":
      return a.tiers.map((t: Tier) => (t === "member" ? "1st years" : TIER_LABELS[t])).join(" + ");
    case "years":
      return `${[...a.years].sort().map(ordinal).join(", ")} years`;
    case "project":
      return extra.projectTitle ? `Team: ${extra.projectTitle}` : "Project team";
    case "custom":
      return extra.customCount !== undefined
        ? `${extra.customCount} ${extra.customCount === 1 ? "person" : "people"}`
        : "Hand-picked people";
  }
}

/** Default audience per type (docs/modules/02 §1) [Open C15 default]. */
export function defaultAudienceFor(type: string, firstProjectId?: string): Audience {
  switch (type) {
    case "workshop":
    case "year_meet":
      return { kind: "years", years: [1] };
    case "council":
      return { kind: "tiers", tiers: ["council"] };
    case "project_meet":
      return firstProjectId ? { kind: "project", projectId: firstProjectId } : { kind: "custom" };
    default:
      return { kind: "all" };
  }
}

export const SOURCE_LABELS: Record<string, string> = {
  meet_report: "Meet report",
  meet_pdf: "Meet report PDF",
  text_import: "Pasted list",
  text: "Pasted list",
  manual: "Marked by hand",
  migration: "Past records",
  csv_migration: "Past records CSV",
};
