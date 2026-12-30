import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Chip, type ChipTone } from "./chip";

export type StatusDef = { label: string; tone: ChipTone; icon: LucideIcon };

/** Status = icon + text + colour, never colour alone (docs/08 §9). */
export function StatusBadge({ status, className }: { status: StatusDef; className?: string }) {
  const Icon = status.icon;
  return (
    <Chip tone={status.tone} icon={<Icon aria-hidden />} className={cn(className)}>
      {status.label}
    </Chip>
  );
}
