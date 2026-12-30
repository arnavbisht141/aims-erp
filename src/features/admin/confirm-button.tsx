"use client";
import { useState, useTransition, type ReactNode } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";

/**
 * For the few admin actions with side effects worth a second tap (signing someone out everywhere,
 * removing a tech admin). Everything reversible elsewhere acts at once (docs/08 §6).
 */
export function ConfirmButton({
  label,
  title,
  body,
  confirmLabel,
  danger = true,
  run,
  variant = "secondary",
  size = "md",
  disabled,
  className,
}: {
  label: ReactNode;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  /** Resolve true to close the sheet (the action succeeded). */
  run: () => Promise<boolean>;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <>
      <Button
        variant={variant}
        size={size}
        disabled={disabled}
        onClick={() => setOpen(true)}
        className={className}
      >
        {label}
      </Button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={title}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant={danger ? "danger" : "primary"}
              disabled={pending}
              onClick={() =>
                start(async () => {
                  if (await run()) setOpen(false);
                })
              }
            >
              {confirmLabel}
            </Button>
          </div>
        }
      >
        <div className="text-sm text-pretty text-fg-muted">{body}</div>
      </Sheet>
    </>
  );
}
