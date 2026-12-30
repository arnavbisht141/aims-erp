"use client";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export function CopyButton({
  value,
  label,
  className,
}: {
  value: string;
  label: string;
  className?: string;
}) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label={`Copy ${label}`}
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-lg text-fg-subtle hover:bg-surface-sunken hover:text-fg",
        className,
      )}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          toast.success(`${label.charAt(0).toUpperCase()}${label.slice(1)} copied.`);
          setTimeout(() => setDone(false), 1500);
        } catch {
          toast.error("Couldn't copy. Long-press to copy instead.");
        }
      }}
    >
      {done ? <Check className="size-4" /> : <Copy className="size-4" />}
    </button>
  );
}
