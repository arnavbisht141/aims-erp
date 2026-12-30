"use client";
import { useId, useState, type KeyboardEvent } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type MemberOption = { id: string; name: string; avatarUrl: string | null; detail?: string };

/**
 * Type a name, pick a person. Results show inline under the field (no popover), which behaves well
 * with the phone keyboard open. Arrow keys and Enter work too.
 */
export function MemberPicker({
  id,
  options,
  value,
  onChange,
  placeholder = "Search by name",
  invalid,
}: {
  id?: string;
  options: MemberOption[];
  value: string | null;
  onChange: (id: string | null) => void;
  placeholder?: string;
  invalid?: boolean;
}) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const selected = value ? options.find((o) => o.id === value) : undefined;

  if (selected) {
    return (
      <div className="flex h-11 items-center gap-2 rounded-lg border border-border bg-surface pr-1 pl-3">
        <Avatar name={selected.name} src={selected.avatarUrl} size="xs" />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{selected.name}</span>
        {selected.detail ? (
          <span className="hidden text-xs text-fg-subtle sm:inline">{selected.detail}</span>
        ) : null}
        <button
          type="button"
          onClick={() => onChange(null)}
          className="h-9 rounded-md px-3 text-sm font-medium text-accent-ink hover:bg-surface-sunken"
        >
          Change
        </button>
      </div>
    );
  }

  const needle = q.trim().toLowerCase();
  const matches = needle ? options.filter((o) => o.name.toLowerCase().includes(needle)).slice(0, 6) : [];

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!matches.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (a + 1) % matches.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (a - 1 + matches.length) % matches.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const pick = matches[active];
      if (pick) {
        onChange(pick.id);
        setQ("");
      }
    }
  }

  return (
    <div>
      <Input
        id={id}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        role="combobox"
        aria-expanded={matches.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={matches[active] ? `${listId}-${matches[active].id}` : undefined}
        aria-invalid={invalid || undefined}
        autoComplete="off"
      />
      {matches.length ? (
        <ul
          id={listId}
          role="listbox"
          className="mt-1 overflow-hidden rounded-lg border border-border bg-surface-raised"
        >
          {matches.map((o, i) => (
            <li key={o.id} id={`${listId}-${o.id}`} role="option" aria-selected={i === active}>
              <button
                type="button"
                tabIndex={-1}
                onMouseEnter={() => setActive(i)}
                onClick={() => {
                  onChange(o.id);
                  setQ("");
                }}
                className={cn(
                  "flex min-h-11 w-full items-center gap-3 px-3 text-left text-sm",
                  i === active && "bg-surface-sunken",
                )}
              >
                <Avatar name={o.name} src={o.avatarUrl} size="xs" />
                <span className="min-w-0 flex-1 truncate">{o.name}</span>
                {o.detail ? <span className="shrink-0 text-xs text-fg-subtle">{o.detail}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : needle ? (
        <p className="mt-2 text-sm text-fg-subtle">Nobody by that name.</p>
      ) : null}
    </div>
  );
}
