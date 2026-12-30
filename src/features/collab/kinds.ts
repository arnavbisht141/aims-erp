import { BookOpen, FlaskConical, Handshake, Trophy, UsersRound, type LucideIcon } from "lucide-react";
import { COLLAB_KIND_LABELS, type CollabKind } from "@/features/projects/logic";

export const COLLAB_KIND_ICONS: Record<CollabKind, LucideIcon> = {
  teammates_for_project: UsersRound,
  research_partner: FlaskConical,
  hackathon_team: Trophy,
  study_buddy: BookOpen,
  other: Handshake,
};

export const COLLAB_KIND_HINTS: Record<CollabKind, string> = {
  teammates_for_project: "People to build a project with",
  research_partner: "Someone to read, run experiments and write with",
  hackathon_team: "A team for an upcoming hackathon",
  study_buddy: "Learn something together, keep each other going",
  other: "Anything else you need a person for",
};

export { COLLAB_KIND_LABELS };
