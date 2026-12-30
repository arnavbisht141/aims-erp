"use client";
import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth/client";

export function SignOutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  return (
    <button
      type="button"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        await authClient.signOut();
        router.replace("/sign-in");
        router.refresh();
      }}
      className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-sm font-medium text-danger hover:bg-surface-sunken"
    >
      <LogOut className="size-5" aria-hidden />
      {pending ? "Signing out…" : "Sign out"}
    </button>
  );
}
