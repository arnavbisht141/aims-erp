import { Archive, CircleDot, CircleX, Hourglass, Pause, Rocket } from "lucide-react";
import type { StatusDef } from "@/components/ui/status";
import type { ProjectStatus } from "./logic";

/** Status = icon + text + colour, never colour alone (docs/08 §9). */
export const PROJECT_STATUS: Record<ProjectStatus, StatusDef> = {
  proposed: { label: "Waiting for review", tone: "warning", icon: Hourglass },
  rejected: { label: "Not approved", tone: "danger", icon: CircleX },
  active: { label: "Active", tone: "success", icon: CircleDot },
  paused: { label: "Paused", tone: "neutral", icon: Pause },
  completed: { label: "Shipped", tone: "accent", icon: Rocket },
  archived: { label: "Archived", tone: "outline", icon: Archive },
};
