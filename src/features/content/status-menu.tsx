"use client";
import { Check, ChevronDown } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { Chip } from "@/components/ui/chip";
import { DropdownContent } from "@/components/ui/dropdown";
import { cn } from "@/lib/utils";
import { CONTENT_STATUSES, type ContentStatus } from "./schema";
import { CONTENT_STATUS_DEFS } from "./status";

/**
 * The status badge as a menu: how content moves along the pipeline on a phone (docs/modules/09 §3).
 * The trigger keeps a 44px tap area around the small badge.
 */
export function StatusMenu({
  status,
  onChange,
  disabled,
  label,
}: {
  status: ContentStatus;
  onChange: (next: ContentStatus) => void;
  disabled?: boolean;
  /** For screen readers, e.g. the item's title. */
  label: string;
}) {
  const def = CONTENT_STATUS_DEFS[status];
  const Icon = def.icon;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        disabled={disabled}
        aria-label={`Status of ${label}: ${def.label}. Change status`}
        className="-m-2 inline-flex min-h-11 items-center rounded-lg p-2 outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-60"
      >
        <Chip tone={def.tone} icon={<Icon aria-hidden />}>
          {def.label}
          <ChevronDown className="-mr-0.5" aria-hidden />
        </Chip>
      </DropdownMenu.Trigger>
      <DropdownContent align="start">
        <DropdownMenu.RadioGroup
          value={status}
          onValueChange={(v) => v !== status && onChange(v as ContentStatus)}
        >
          {CONTENT_STATUSES.map((s) => {
            const d = CONTENT_STATUS_DEFS[s];
            const ItemIcon = d.icon;
            return (
              <DropdownMenu.RadioItem
                key={s}
                value={s}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm outline-none select-none data-[highlighted]:bg-surface-sunken",
                  s === status && "font-medium",
                )}
              >
                <ItemIcon className="size-4 text-fg-subtle" aria-hidden />
                <span className="flex-1">{d.label}</span>
                <DropdownMenu.ItemIndicator>
                  <Check className="size-4 text-accent-ink" aria-hidden />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            );
          })}
        </DropdownMenu.RadioGroup>
      </DropdownContent>
    </DropdownMenu.Root>
  );
}
