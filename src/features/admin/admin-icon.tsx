import {
  Activity,
  Award,
  BadgeCheck,
  Handshake,
  Inbox,
  KeyRound,
  Layers,
  ScrollText,
  Settings,
  Upload,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { AdminSection } from "./sections";

const ICONS: Record<AdminSection["icon"], LucideIcon> = {
  users: Users,
  inbox: Inbox,
  layers: Layers,
  badge: BadgeCheck,
  key: KeyRound,
  upload: Upload,
  scroll: ScrollText,
  settings: Settings,
  activity: Activity,
  handshake: Handshake,
  award: Award,
};

export function AdminIcon({ name }: { name: AdminSection["icon"] }) {
  const Icon = ICONS[name];
  return (
    <span className="flex size-10 items-center justify-center rounded-lg bg-surface-sunken text-fg-muted">
      <Icon className="size-5" aria-hidden />
    </span>
  );
}
