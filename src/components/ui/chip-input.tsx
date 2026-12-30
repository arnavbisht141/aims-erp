"use client";
import { Plus, X } from "lucide-react";
import { useId, useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

/**
 * Pick skills/tags from suggestions, or add your own (Enter or comma). Dedupes case-insensitively.
 */
export function ChipInput({
  value,
  onChange,
  suggestions = [],
  placeholder = "Add and press Enter",
  max = 15,
  id,
  invalid,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  suggestions?: string[];
  placeholder?: string;
  max?: number;
  id?: string;
  invalid?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const listId = useId();
  const lower = new Set(value.map((v) => v.toLowerCase()));

  function add(raw: string) {
    const v = raw.trim().replace(/\s+/g, " ").slice(0, 40);
    if (!v || lower.has(v.toLowerCase()) || value.length >= max) return;
    onChange([...value, v]);
    setDraft("");
  }
  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      add(draft);
    } else if (e.key === "Backspace" && !draft && value.length) {
      onChange(value.slice(0, -1));
    }
  }
  const filtered = suggestions
    .filter((s) => !lower.has(s.toLowerCase()) && s.toLowerCase().includes(draft.trim().toLowerCase()))
    .slice(0, 12);

  return (
    <div className="flex flex-col gap-3">
      <div
        className={cn(
          "flex min-h-11 flex-wrap items-center gap-2 rounded-lg border border-border bg-surface px-2 py-1.5 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25",
          invalid && "border-danger",
        )}
      >
        {value.map((v) => (
          <span
            key={v}
            className="inline-flex h-8 items-center gap-1 rounded-full bg-accent-soft pr-1 pl-3 text-sm text-accent-ink"
          >
            {v}
            <button
              type="button"
              onClick={() => onChange(value.filter((x) => x !== v))}
              className="flex size-6 items-center justify-center rounded-full hover:bg-accent/15"
              aria-label={`Remove ${v}`}
            >
              <X className="size-3.5" />
            </button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => draft && add(draft)}
          placeholder={value.length ? "" : placeholder}
          aria-describedby={listId}
          className="h-8 min-w-32 flex-1 bg-transparent px-1 text-base outline-none placeholder:text-fg-subtle sm:text-sm"
          disabled={value.length >= max}
        />
      </div>
      {filtered.length > 0 ? (
        <div id={listId} className="flex flex-wrap gap-2" aria-label="Suggestions">
          {filtered.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => add(s)}
              className="inline-flex h-8 items-center gap-1 rounded-full border border-border px-3 text-sm text-fg-muted transition-colors hover:border-border-strong hover:text-fg"
            >
              <Plus className="size-3.5" />
              {s}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
