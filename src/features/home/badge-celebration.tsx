"use client";
import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { BadgeSticker } from "@/features/people/badge-tile";
import { useAction } from "@/lib/use-action";
import { markBadgesCelebrated } from "@/server/actions/notifications";

type NewBadge = {
  key: string;
  name: string;
  description: string;
  level: number;
  message: string | null;
  category: string;
};

/**
 * A badge is a real achievement, so it gets one moment (docs/08 §7): a sheet with the sticker popping in.
 * Dismissing it records celebratedAt on the server so it shows once, on whichever device you open first.
 */
export function BadgeCelebration({ badges }: { badges: NewBadge[] }) {
  const [open, setOpen] = useState(badges.length > 0);
  const reduce = useReducedMotion();
  const { run, pending } = useAction(markBadgesCelebrated);
  if (!badges.length) return null;

  const first = badges[0]!;
  const title = badges.length === 1 ? `New badge: ${first.name}` : `${badges.length} new badges`;

  function dismiss() {
    setOpen(false);
    void run({});
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => (next ? setOpen(true) : dismiss())}
      title={title}
      description="Earned, not given. It's on your profile now."
      footer={
        <Button className="w-full" onClick={dismiss} disabled={pending}>
          Nice
        </Button>
      }
    >
      <ul className="flex flex-wrap justify-center gap-8 py-6">
        {badges.map((b, i) => (
          <motion.li
            key={`${b.key}:${b.level}`}
            className="flex w-36 flex-col items-center gap-3 text-center"
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.8, rotate: -6 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1, rotate: 0 }}
            // A gentle spring (damping ratio ≈ 0.7): one soft settle, no wobble (docs/08 §7).
            transition={
              reduce
                ? { duration: 0.15 }
                : { type: "spring", stiffness: 260, damping: 22, delay: 0.1 + i * 0.1 }
            }
          >
            <BadgeSticker category={b.category} level={b.level} size="lg" />
            <span className="font-display text-base leading-tight font-semibold">{b.name}</span>
            <span className="text-sm text-fg-muted">{b.message ?? b.description}</span>
          </motion.li>
        ))}
      </ul>
    </Sheet>
  );
}
