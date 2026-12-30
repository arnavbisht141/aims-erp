"use client";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { SwitchRow } from "@/components/ui/switch";
import { setEmailPreference } from "@/server/actions/notifications";

type Pref = { category: string; label: string; emailEnabled: boolean };

export function NotificationPrefsForm({ prefs }: { prefs: Pref[] }) {
  const [optimistic, setOptimistic] = useOptimistic(prefs, (state, next: Pref) =>
    state.map((p) => (p.category === next.category ? next : p)),
  );
  const [, start] = useTransition();
  return (
    <div className="divide-y divide-border rounded-xl border border-border bg-surface px-4">
      {optimistic.map((p) => (
        <SwitchRow
          key={p.category}
          id={`pref-${p.category}`}
          label={p.label}
          checked={p.emailEnabled}
          onCheckedChange={(v) =>
            start(async () => {
              setOptimistic({ ...p, emailEnabled: v });
              const res = await setEmailPreference({ category: p.category as never, emailEnabled: v });
              if (!res.ok) toast.error(res.error.message);
            })
          }
        />
      ))}
    </div>
  );
}
