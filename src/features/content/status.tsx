import { CalendarClock, Camera, CircleCheck, Eye, Lightbulb, PenLine, Scissors } from "lucide-react";
import type { StatusDef } from "@/components/ui/status";
import type { ContentStatus } from "./schema";

/** The pipeline as status badges: icon + text + colour (docs/08 §9). */
export const CONTENT_STATUS_DEFS: Record<ContentStatus, StatusDef> = {
  idea: { label: "Idea", tone: "neutral", icon: Lightbulb },
  scripting: { label: "Scripting", tone: "neutral", icon: PenLine },
  shooting: { label: "Shooting", tone: "info", icon: Camera },
  editing: { label: "Editing", tone: "info", icon: Scissors },
  review: { label: "Review", tone: "warning", icon: Eye },
  scheduled: { label: "Scheduled", tone: "accent", icon: CalendarClock },
  posted: { label: "Posted", tone: "success", icon: CircleCheck },
};
