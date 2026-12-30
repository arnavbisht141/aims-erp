import {
  Briefcase,
  Calendar,
  CalendarRange,
  Clapperboard,
  Contact,
  GraduationCap,
  Home,
  Library,
  ListChecks,
  Megaphone,
  Rocket,
  Settings,
  Shield,
  UserRound,
  UsersRound,
  Vote,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  home: Home,
  calendar: Calendar,
  rocket: Rocket,
  briefcase: Briefcase,
  "users-round": UsersRound,
  contact: Contact,
  library: Library,
  "graduation-cap": GraduationCap,
  "list-checks": ListChecks,
  vote: Vote,
  megaphone: Megaphone,
  "calendar-range": CalendarRange,
  clapperboard: Clapperboard,
  shield: Shield,
  settings: Settings,
  user: UserRound,
};

export function NavIcon({ name, className }: { name: string; className?: string }) {
  const Icon = ICONS[name] ?? Home;
  return <Icon className={className} aria-hidden />;
}
