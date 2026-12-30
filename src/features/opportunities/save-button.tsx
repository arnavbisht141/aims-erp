"use client";
import { Star } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";
import { setOpportunitySaved } from "@/server/actions/opportunities";

/** Optimistic save ⭐: flips instantly, rolls back if the server says no (docs/08 §1 "fast feels fun"). */
export function SaveButton({
  id,
  initialSaved,
  hasDeadline,
}: {
  id: string;
  initialSaved: boolean;
  hasDeadline: boolean;
}) {
  const [saved, setSaved] = useState(initialSaved);
  const { run } = useAction(setOpportunitySaved);
  return (
    <Button
      variant="secondary"
      aria-pressed={saved}
      onClick={() => {
        const next = !saved;
        setSaved(next);
        void run(
          { id, saved: next },
          {
            success: next
              ? hasDeadline
                ? "Saved. We'll remind you 3 days and 1 day before it closes."
                : "Saved to your list."
              : undefined,
          },
        ).then((res) => {
          if (!res.ok) setSaved(!next);
        });
      }}
    >
      <Star className={cn("transition-colors", saved && "fill-accent text-accent")} aria-hidden />
      {saved ? "Saved" : "Save"}
    </Button>
  );
}
