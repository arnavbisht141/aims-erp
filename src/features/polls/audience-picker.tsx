"use client";
import { Segmented } from "@/components/ui/segmented";
import { TIERS, TIER_LABELS, type Tier } from "@/lib/tiers";
import { cn } from "@/lib/utils";
import type { SimpleAudience } from "./audience";

const YEARS = [1, 2, 3, 4] as const;
const YEAR_LABELS: Record<number, string> = { 1: "1st year", 2: "2nd year", 3: "3rd year", 4: "4th year" };

function Toggle({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "inline-flex h-11 items-center rounded-full border px-4 text-sm font-medium transition-colors",
        pressed
          ? "border-fg bg-fg text-bg"
          : "border-border bg-surface text-fg-muted hover:border-border-strong hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}

/** Everyone, some tiers, or some years. Used by polls and announcements. */
export function AudiencePicker({
  value,
  onChange,
  error,
}: {
  value: SimpleAudience;
  onChange: (a: SimpleAudience) => void;
  error?: string | null;
}) {
  return (
    <div className="flex flex-col gap-3">
      <Segmented<SimpleAudience["kind"]>
        label="Audience"
        value={value.kind}
        className="w-full sm:w-auto"
        options={[
          { value: "all", label: "Everyone" },
          { value: "tiers", label: "By tier" },
          { value: "years", label: "By year" },
        ]}
        onValueChange={(kind) => {
          if (kind === "all") onChange({ kind: "all" });
          else if (kind === "tiers")
            onChange({ kind: "tiers", tiers: value.kind === "tiers" ? value.tiers : [] });
          else onChange({ kind: "years", years: value.kind === "years" ? value.years : [] });
        }}
      />
      {value.kind === "tiers" ? (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Tiers">
          {TIERS.map((t: Tier) => (
            <Toggle
              key={t}
              pressed={value.tiers.includes(t)}
              onClick={() =>
                onChange({
                  kind: "tiers",
                  tiers: value.tiers.includes(t) ? value.tiers.filter((x) => x !== t) : [...value.tiers, t],
                })
              }
            >
              {TIER_LABELS[t]}
            </Toggle>
          ))}
        </div>
      ) : null}
      {value.kind === "years" ? (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Years">
          {YEARS.map((y) => (
            <Toggle
              key={y}
              pressed={value.years.includes(y)}
              onClick={() =>
                onChange({
                  kind: "years",
                  years: value.years.includes(y)
                    ? value.years.filter((x) => x !== y)
                    : [...value.years, y].sort(),
                })
              }
            >
              {YEAR_LABELS[y]}
            </Toggle>
          ))}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : value.kind !== "all" ? (
        <p className="text-sm text-fg-subtle">
          Council and Honorable can always see it; only the picked group is asked.
        </p>
      ) : null}
    </div>
  );
}
