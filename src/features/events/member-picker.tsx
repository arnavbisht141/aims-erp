"use client";
import { Search, UserPlus, X } from "lucide-react";
import { useDeferredValue, useState } from "react";
import type { PersonRef } from "@/components/shared/person-chip";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

/**
 * Pick several members: chips for who's picked, and a searchable sheet to add more. A sheet rather
 * than a combobox, so it works one-handed on a phone (docs/08 §1). Used for event organizers and
 * content collaborators.
 */
export function MemberPicker({
  label,
  options,
  value,
  onChange,
  max,
  addLabel = "Add people",
  locked = [],
}: {
  label: string;
  options: PersonRef[];
  value: string[];
  onChange: (ids: string[]) => void;
  max?: number;
  addLabel?: string;
  /** Shown as picked but not removable (e.g. "you", added automatically). */
  locked?: string[];
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const deferred = useDeferredValue(query);
  const byId = new Map(options.map((o) => [o.id, o]));
  const picked = [...locked.filter((id) => !value.includes(id)), ...value]
    .map((id) => byId.get(id))
    .filter((p): p is PersonRef => !!p);
  const needle = deferred.trim().toLowerCase();
  const shown = needle ? options.filter((o) => o.name.toLowerCase().includes(needle)) : options;
  const full = max !== undefined && value.length >= max;

  function toggle(id: string) {
    if (value.includes(id)) onChange(value.filter((x) => x !== id));
    else if (!full) onChange([...value, id]);
  }

  return (
    <div className="flex flex-col gap-2">
      {picked.length ? (
        <ul className="flex flex-wrap gap-2" aria-label={label}>
          {picked.map((p) => {
            const isLocked = locked.includes(p.id);
            return (
              <li key={p.id}>
                {isLocked ? (
                  <span className="inline-flex h-11 items-center gap-2 rounded-full border border-border bg-surface pr-4 pl-1.5 text-sm">
                    <Avatar name={p.name} src={p.avatarUrl} size="sm" />
                    {p.name}
                    <span className="text-fg-subtle">(you)</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => toggle(p.id)}
                    aria-label={`Remove ${p.name}`}
                    className="inline-flex h-11 items-center gap-2 rounded-full border border-border bg-surface pr-3 pl-1.5 text-sm transition-colors hover:border-border-strong"
                  >
                    <Avatar name={p.name} src={p.avatarUrl} size="sm" />
                    {p.name}
                    <X className="size-4 text-fg-subtle" aria-hidden />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
      <Button variant="secondary" className="self-start" onClick={() => setOpen(true)}>
        <UserPlus /> {addLabel}
      </Button>

      <Sheet
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setQuery("");
        }}
        title={label}
        description={max !== undefined ? `Up to ${max}.` : undefined}
        footer={
          <Button className="w-full sm:w-auto" onClick={() => setOpen(false)}>
            Done{value.length ? ` · ${value.length} picked` : ""}
          </Button>
        }
      >
        <div className="relative mb-2">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle"
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name"
            aria-label="Search by name"
            className="h-11 w-full rounded-lg border border-border bg-surface pr-3 pl-9 text-base placeholder:text-fg-subtle focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/25 focus-visible:outline-none sm:text-sm"
          />
        </div>
        {shown.length === 0 ? (
          <p className="py-6 text-center text-sm text-fg-subtle">Nobody by that name.</p>
        ) : (
          <ul className="-mx-2">
            {shown.map((o) => {
              const checked = value.includes(o.id) || locked.includes(o.id);
              const disabled = locked.includes(o.id) || (!checked && full);
              return (
                <li key={o.id}>
                  <label
                    className={cn(
                      "flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-surface-sunken",
                      disabled && !checked && "cursor-not-allowed opacity-50",
                    )}
                  >
                    <Checkbox
                      checked={checked}
                      disabled={disabled}
                      onCheckedChange={() => toggle(o.id)}
                      aria-label={o.name}
                    />
                    <Avatar name={o.name} src={o.avatarUrl} size="sm" />
                    <span className="truncate text-sm">{o.name}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </Sheet>
    </div>
  );
}
