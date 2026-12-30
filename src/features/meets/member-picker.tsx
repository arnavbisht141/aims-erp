"use client";
import { Search, X } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

export type PickPerson = { id: string; name: string; avatarUrl: string | null; year?: string };

const fold = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Rank: name starts with the query, then a word starts with it, then it appears anywhere. */
export function searchPeople(
  people: readonly PickPerson[],
  query: string,
  exclude?: ReadonlySet<string>,
  limit = 8,
): PickPerson[] {
  const q = fold(query.trim());
  if (!q) return [];
  const scored: { p: PickPerson; s: number }[] = [];
  for (const p of people) {
    if (exclude?.has(p.id)) continue;
    const n = fold(p.name);
    const s = n.startsWith(q) ? 0 : n.split(/\s+/).some((w) => w.startsWith(q)) ? 1 : n.includes(q) ? 2 : -1;
    if (s >= 0) scored.push({ p, s });
  }
  return scored
    .sort((a, b) => a.s - b.s || a.p.name.localeCompare(b.p.name))
    .slice(0, limit)
    .map((x) => x.p);
}

/** Type a name, tap a person. Big rows for thumbs; works with the keyboard too. */
export function MemberPicker({
  people,
  onPick,
  exclude,
  placeholder = "Search by name",
  autoFocus,
  initialQuery = "",
  className,
}: {
  people: readonly PickPerson[];
  onPick: (person: PickPerson) => void;
  exclude?: ReadonlySet<string>;
  placeholder?: string;
  autoFocus?: boolean;
  initialQuery?: string;
  className?: string;
}) {
  const [q, setQ] = useState(initialQuery);
  const id = useId();
  const results = useMemo(() => searchPeople(people, q, exclude), [people, q, exclude]);
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle"
          aria-hidden
        />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          aria-controls={id}
          autoFocus={autoFocus}
          className="h-11 w-full rounded-lg border border-border bg-surface pr-10 pl-9 text-base placeholder:text-fg-subtle hover:border-border-strong focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/25 focus-visible:outline-none sm:text-sm [&::-webkit-search-cancel-button]:hidden"
        />
        {q ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => setQ("")}
            className="absolute top-1/2 right-1.5 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-fg-subtle hover:text-fg"
          >
            <X className="size-4" />
          </button>
        ) : null}
      </div>
      <ul
        id={id}
        aria-live="polite"
        className={cn("flex flex-col", results.length && "overflow-hidden rounded-lg border border-border")}
      >
        {results.map((p) => (
          <li key={p.id} className="border-b border-border last:border-0">
            <button
              type="button"
              onClick={() => {
                onPick(p);
                setQ("");
              }}
              className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-surface-sunken focus-visible:bg-surface-sunken focus-visible:outline-none"
            >
              <Avatar name={p.name} src={p.avatarUrl} size="sm" />
              <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
              {p.year ? <span className="shrink-0 text-fg-subtle">{p.year}</span> : null}
            </button>
          </li>
        ))}
        {q.trim() && results.length === 0 ? (
          <li className="px-1 text-sm text-fg-subtle">Nobody by that name.</li>
        ) : null}
      </ul>
    </div>
  );
}
