"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth/client";

export function GoogleButton({ next }: { next: string }) {
  const [pending, setPending] = useState(false);
  return (
    <Button
      size="lg"
      className="w-full"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        const { error } = await authClient.signIn.social({
          provider: "google",
          callbackURL: next,
          errorCallbackURL: "/not-on-list",
        });
        if (error) {
          setPending(false);
          toast.error("Couldn't reach Google. Try again in a sec.");
        }
      }}
    >
      <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
        <path
          fill="#fff"
          d="M21.6 12.23c0-.68-.06-1.36-.18-2.02H12v3.83h5.4a4.6 4.6 0 0 1-2 3.03v2.5h3.24c1.9-1.75 2.96-4.33 2.96-7.34Z"
          opacity=".95"
        />
        <path
          fill="#fff"
          d="M12 22c2.7 0 4.98-.9 6.64-2.43l-3.24-2.5c-.9.6-2.05.95-3.4.95-2.6 0-4.81-1.76-5.6-4.12H3.06v2.58A10 10 0 0 0 12 22Z"
          opacity=".8"
        />
        <path
          fill="#fff"
          d="M6.4 13.9a6 6 0 0 1 0-3.8V7.52H3.06a10 10 0 0 0 0 8.96L6.4 13.9Z"
          opacity=".65"
        />
        <path
          fill="#fff"
          d="M12 5.98c1.47 0 2.79.5 3.83 1.5l2.87-2.87A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.94 5.52L6.4 10.1C7.19 7.74 9.4 5.98 12 5.98Z"
          opacity=".9"
        />
      </svg>
      {pending ? "Opening Google…" : "Continue with Google"}
    </Button>
  );
}
