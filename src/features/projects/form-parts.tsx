"use client";
import { Minus, Plus, Trash2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChipInput } from "@/components/ui/chip-input";
import { Input, Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { guessLinkKind, PROJECT_LINK_KINDS, PROJECT_LINK_LABELS, type ProjectLinkKind } from "./logic";

/** Radio options as tappable cards: native radios underneath, so keyboard and screen readers just work. */
export function RadioCards<T extends string>({
  name,
  legend,
  value,
  onChange,
  options,
  columns = 3,
}: {
  name: string;
  legend: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; hint?: string; icon?: LucideIcon }[];
  columns?: 2 | 3;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium text-fg">{legend}</legend>
      <div className={cn("grid gap-2", columns === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
        {options.map((o) => {
          const Icon = o.icon;
          return (
            <label
              key={o.value}
              className="flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border border-border bg-surface p-3 transition-colors hover:border-border-strong has-[:checked]:border-accent has-[:checked]:bg-accent-soft/60 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent/30"
            >
              <input
                type="radio"
                name={name}
                value={o.value}
                checked={value === o.value}
                onChange={() => onChange(o.value)}
                className="sr-only"
              />
              {Icon ? <Icon className="mt-0.5 size-5 shrink-0 text-fg-subtle" aria-hidden /> : null}
              <span className="flex min-w-0 flex-col">
                <span className="text-sm font-medium text-fg">{o.label}</span>
                {o.hint ? <span className="text-sm text-fg-subtle">{o.hint}</span> : null}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** − n + with 44px buttons: easier than a number keyboard for small counts. */
export function Stepper({
  value,
  onChange,
  min = 1,
  max = 10,
  label,
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  label: string;
}) {
  return (
    <div
      className="inline-flex items-center rounded-lg border border-border bg-surface"
      role="group"
      aria-label={label}
    >
      <button
        type="button"
        className="flex size-11 items-center justify-center text-fg-muted hover:text-fg disabled:opacity-40"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        aria-label={`Fewer ${label.toLowerCase()}`}
      >
        <Minus className="size-4" />
      </button>
      <span className="tabular w-8 text-center text-sm font-semibold" aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        className="flex size-11 items-center justify-center text-fg-muted hover:text-fg disabled:opacity-40"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        aria-label={`More ${label.toLowerCase()}`}
      >
        <Plus className="size-4" />
      </button>
    </div>
  );
}

export type LinkDraft = { kind: ProjectLinkKind; url: string; label: string };

export function ProjectLinksEditor({
  links,
  onChange,
  max = 8,
}: {
  links: LinkDraft[];
  onChange: (l: LinkDraft[]) => void;
  max?: number;
}) {
  return (
    <div className="flex flex-col gap-3">
      {links.map((l, i) => (
        <div key={i} className="flex gap-2">
          <Select
            aria-label="Link type"
            className="w-28 shrink-0"
            value={l.kind}
            onChange={(e) =>
              onChange(links.map((x, j) => (j === i ? { ...x, kind: e.target.value as ProjectLinkKind } : x)))
            }
          >
            {PROJECT_LINK_KINDS.map((k) => (
              <option key={k} value={k}>
                {PROJECT_LINK_LABELS[k]}
              </option>
            ))}
          </Select>
          <Input
            aria-label={`${PROJECT_LINK_LABELS[l.kind]} link`}
            inputMode="url"
            placeholder="https://"
            value={l.url}
            onChange={(e) => onChange(links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))}
            onBlur={(e) => {
              // Nudge the type once a URL is pasted, unless someone already picked one.
              if (l.kind === "other")
                onChange(
                  links.map((x, j) => (j === i ? { ...x, kind: guessLinkKind(e.target.value.trim()) } : x)),
                );
            }}
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label="Remove link"
            onClick={() => onChange(links.filter((_, j) => j !== i))}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      {links.length < max ? (
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          onClick={() => onChange([...links, { kind: "other", url: "", label: "" }])}
        >
          <Plus /> Add a link
        </Button>
      ) : null}
    </div>
  );
}

export type RoleDraft = { title: string; skills: string[]; slots: number };

export function RolesEditor({
  roles,
  onChange,
  skillSuggestions,
}: {
  roles: RoleDraft[];
  onChange: (r: RoleDraft[]) => void;
  skillSuggestions: string[];
}) {
  const set = (i: number, patch: Partial<RoleDraft>) =>
    onChange(roles.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="flex flex-col gap-3">
      {roles.map((r, i) => (
        <div key={i} className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-3 sm:p-4">
          <div className="flex gap-2">
            <Input
              aria-label="Role title"
              placeholder="Frontend dev"
              value={r.title}
              maxLength={60}
              onChange={(e) => set(i, { title: e.target.value })}
            />
            <Button
              variant="ghost"
              size="icon"
              aria-label="Remove role"
              onClick={() => onChange(roles.filter((_, j) => j !== i))}
            >
              <Trash2 />
            </Button>
          </div>
          <ChipInput
            value={r.skills}
            onChange={(skills) => set(i, { skills })}
            suggestions={skillSuggestions}
            placeholder="Skills that help, e.g. React"
            max={8}
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-fg-muted">How many people?</span>
            <Stepper label="Slots" value={r.slots} onChange={(slots) => set(i, { slots })} />
          </div>
        </div>
      ))}
      {roles.length < 6 ? (
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          onClick={() => onChange([...roles, { title: "", skills: [], slots: 1 }])}
        >
          <Plus /> Add an open role
        </Button>
      ) : null}
    </div>
  );
}

export type TeamDraft = { memberId: string; role: "lead" | "member"; roleTitle: string };
export type MemberOption = { id: string; name: string };

export function TeamEditor({
  team,
  onChange,
  options,
}: {
  team: TeamDraft[];
  onChange: (t: TeamDraft[]) => void;
  options: MemberOption[];
}) {
  const set = (i: number, patch: Partial<TeamDraft>) =>
    onChange(team.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  const chosen = new Set(team.map((t) => t.memberId));
  return (
    <div className="flex flex-col gap-3">
      {team.map((t, i) => (
        <div
          key={i}
          className="grid grid-cols-1 gap-2 rounded-xl border border-border bg-surface p-3 sm:grid-cols-[minmax(0,1fr)_120px_minmax(0,1fr)_auto] sm:items-center sm:border-0 sm:bg-transparent sm:p-0"
        >
          <Select
            aria-label="Member"
            value={t.memberId}
            onChange={(e) => set(i, { memberId: e.target.value })}
          >
            <option value="">Pick a member</option>
            {options.map((o) => (
              <option key={o.id} value={o.id} disabled={o.id !== t.memberId && chosen.has(o.id)}>
                {o.name}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Team role"
            value={t.role}
            onChange={(e) => set(i, { role: e.target.value as TeamDraft["role"] })}
          >
            <option value="lead">Lead</option>
            <option value="member">Member</option>
          </Select>
          <Input
            aria-label="Role title"
            placeholder="Role, e.g. ML"
            value={t.roleTitle}
            maxLength={60}
            onChange={(e) => set(i, { roleTitle: e.target.value })}
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label="Remove from team"
            onClick={() => onChange(team.filter((_, j) => j !== i))}
            className="justify-self-end"
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      <Button
        variant="secondary"
        size="sm"
        className="self-start"
        onClick={() =>
          onChange([
            ...team,
            { memberId: "", role: team.some((t) => t.role === "lead") ? "member" : "lead", roleTitle: "" },
          ])
        }
      >
        <Plus /> Add someone
      </Button>
    </div>
  );
}
