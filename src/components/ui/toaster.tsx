"use client";
import { Toaster as Sonner } from "sonner";

/** Toasts sit above the bottom nav on phones; an action button gives Undo (docs/08 §6). */
export function Toaster() {
  return (
    <Sonner
      position="bottom-center"
      offset={{ bottom: 96 }}
      mobileOffset={{ bottom: 88 }}
      toastOptions={{
        classNames: {
          toast:
            "!rounded-xl !border !border-border !bg-surface-raised !text-fg !shadow-float !font-sans !text-sm",
          description: "!text-fg-muted",
          actionButton: "!bg-accent !text-accent-fg !rounded-md !font-medium",
        },
      }}
    />
  );
}
