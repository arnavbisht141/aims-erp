"use client";
import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import type { ReactNode } from "react";
import { Drawer } from "vaul";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "./use-media-query";

type SheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
};

/**
 * Sheets replace modals on phones (docs/08 §1): a bottom drawer under 640px, a centred dialog above.
 * The footer sticks to the bottom so the primary action stays in the thumb zone.
 */
export function Sheet({ open, onOpenChange, title, description, children, footer, className }: SheetProps) {
  const desktop = useMediaQuery("(min-width: 640px)");
  if (!desktop) {
    return (
      <Drawer.Root open={open} onOpenChange={onOpenChange} repositionInputs={false}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-50 bg-black/40" />
          <Drawer.Content
            className={cn(
              "fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-2xl border-t border-border bg-surface-raised outline-none",
              className,
            )}
          >
            <div className="mx-auto mt-3 h-1.5 w-10 shrink-0 rounded-full bg-border-strong" aria-hidden />
            <div className="px-4 pt-3 pb-2">
              <Drawer.Title className="font-display text-lg font-semibold">{title}</Drawer.Title>
              {description ? (
                <Drawer.Description className="mt-1 text-sm text-fg-muted">{description}</Drawer.Description>
              ) : null}
            </div>
            <div className="flex-1 overflow-y-auto px-4 pb-4">{children}</div>
            {footer ? (
              <div className="border-t border-border px-4 pt-3 pb-[max(env(safe-area-inset-bottom),12px)]">
                {footer}
              </div>
            ) : (
              <div className="pb-[env(safe-area-inset-bottom)]" />
            )}
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    );
  }
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <Dialog.Content
          className={cn(
            "fixed top-1/2 left-1/2 z-50 flex max-h-[85dvh] w-[min(560px,calc(100vw-48px))] -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-border bg-surface-raised shadow-float outline-none",
            className,
          )}
        >
          <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-3">
            <div>
              <Dialog.Title className="font-display text-lg font-semibold">{title}</Dialog.Title>
              {description ? (
                <Dialog.Description className="mt-1 text-sm text-fg-muted">{description}</Dialog.Description>
              ) : (
                <Dialog.Description className="sr-only">{title}</Dialog.Description>
              )}
            </div>
            <Dialog.Close
              className="-mt-1 -mr-2 rounded-lg p-2 text-fg-subtle hover:bg-surface-sunken hover:text-fg"
              aria-label="Close"
            >
              <X className="size-5" />
            </Dialog.Close>
          </div>
          <div className="flex-1 overflow-y-auto px-6 pb-6">{children}</div>
          {footer ? <div className="border-t border-border px-6 py-4">{footer}</div> : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
