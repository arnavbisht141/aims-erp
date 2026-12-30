import { Lock } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

/** Rendered politely for direct URL visits to something the viewer can't access (docs/08 §6). */
export function NotForYou({ who, title = "Not for you (yet)" }: { who: string; title?: string }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-16 text-center">
      <span className="mb-4 flex size-12 items-center justify-center rounded-xl bg-surface-sunken text-fg-muted">
        <Lock className="size-6" aria-hidden />
      </span>
      <h1 className="font-display text-xl font-semibold">{title}</h1>
      <p className="mt-2 text-pretty text-fg-muted">
        This page is for {who}. If you think you should have access, ask the council.
      </p>
      <Button asChild variant="secondary" className="mt-6">
        <Link href="/">Back to home</Link>
      </Button>
    </div>
  );
}
