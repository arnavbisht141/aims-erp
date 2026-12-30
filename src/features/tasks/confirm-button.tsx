"use client";
import { useState, type ReactNode } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";

/**
 * A button that asks once before doing something irreversible (docs/08 §6: confirm only when it
 * can't be undone). The confirm step is a sheet, so the decision sits in the thumb zone on phones.
 * Shared by tasks, polls, announcements, events and the content calendar.
 */
export function ConfirmButton({
  children,
  title,
  body,
  confirmLabel = "Delete",
  onConfirm,
  pending,
  variant = "ghost",
  size = "md",
  className,
  danger = true,
}: {
  children: ReactNode;
  title: string;
  body?: string;
  confirmLabel?: string;
  /** Resolve true to close the sheet. */
  onConfirm: () => Promise<boolean>;
  pending?: boolean;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  className?: string;
  danger?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant={variant}
        size={size}
        className={className}
        onClick={() => setOpen(true)}
        disabled={pending}
      >
        {children}
      </Button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={title}
        description={body}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
              Keep it
            </Button>
            <Button
              variant={danger ? "danger" : "primary"}
              disabled={pending}
              onClick={async () => {
                if (await onConfirm()) setOpen(false);
              }}
            >
              {pending ? "Working…" : confirmLabel}
            </Button>
          </div>
        }
      >
        {null}
      </Sheet>
    </>
  );
}
