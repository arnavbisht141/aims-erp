"use client";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Friendly and generic; details go to logs, never to the user (docs/04 §9). */
export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-16 text-center">
      <h1 className="font-display text-xl font-semibold">That didn&apos;t load.</h1>
      <p className="mt-2 text-fg-muted">Something went wrong on our side. Try again in a sec.</p>
      <Button variant="secondary" className="mt-6" onClick={reset}>
        <RotateCcw /> Try again
      </Button>
    </div>
  );
}
