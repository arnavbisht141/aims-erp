"use client";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Dropdown, DropdownContent, DropdownItem, DropdownTrigger } from "@/components/ui/dropdown";
import { Segmented } from "@/components/ui/segmented";
import { StatusBadge } from "@/components/ui/status";
import { PROGRESS_LABELS, PROGRESS_STATUSES, type ProgressStatus } from "@/lib/schemas/learning";
import { useAction } from "@/lib/use-action";
import { setLearningStatus } from "@/server/actions/learning";
import { PROGRESS_DEFS } from "./status";

/** The viewer's own status on a resource page: three big segments, optimistic. */
export function StatusSegmented({ itemId, initial }: { itemId: string; initial: ProgressStatus }) {
  const [status, setStatus] = useState(initial);
  const { run } = useAction(setLearningStatus);
  return (
    <Segmented
      label="Your progress"
      value={status}
      className="w-full"
      options={PROGRESS_STATUSES.map((s) => ({ value: s, label: PROGRESS_LABELS[s] }))}
      onValueChange={(next) => {
        const prev = status;
        setStatus(next);
        void run(
          { id: itemId, status: next },
          {
            onSuccess: (data) => {
              if (data.allDone) toast.success("That's everything on your learning list 🎉");
            },
          },
        ).then((res) => {
          if (!res.ok) setStatus(prev);
        });
      }}
    />
  );
}

/** Compact status picker for list rows. The trigger is the status badge itself, padded to 44px. */
export function StatusMenu({
  value,
  onChange,
  disabled,
  label,
}: {
  value: ProgressStatus;
  onChange: (next: ProgressStatus) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <Dropdown>
      <DropdownTrigger asChild disabled={disabled}>
        <button
          type="button"
          aria-label={`${label}: ${PROGRESS_LABELS[value]}. Change status`}
          className="-my-2 flex min-h-11 items-center gap-1 rounded-lg px-1 disabled:opacity-60"
        >
          <StatusBadge status={PROGRESS_DEFS[value]} />
          <ChevronDown className="size-4 text-fg-subtle" aria-hidden />
        </button>
      </DropdownTrigger>
      <DropdownContent>
        {PROGRESS_STATUSES.map((s) => {
          const Icon = PROGRESS_DEFS[s].icon;
          return (
            <DropdownItem key={s} icon={<Icon />} onSelect={() => s !== value && onChange(s)}>
              {PROGRESS_LABELS[s]}
            </DropdownItem>
          );
        })}
      </DropdownContent>
    </Dropdown>
  );
}
