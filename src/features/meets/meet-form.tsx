"use client";
import { X } from "lucide-react";
import { useMemo, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { SwitchRow } from "@/components/ui/switch";
import type { Audience } from "@/lib/audience";
import { toIstLocalInput } from "@/lib/dates";
import { TIERS, type Tier } from "@/lib/tiers";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";
import { createMeet, updateMeet } from "@/server/actions/meets";
import { defaultAudienceFor } from "./labels";
import { MemberPicker, type PickPerson } from "./member-picker";

type Mode = "online" | "offline" | "hybrid";
type AudienceKind = Audience["kind"];

export type MeetFormInitial = {
  id: string;
  title: string;
  description: string;
  type: string;
  mode: Mode;
  startsAt: Date;
  endsAt: Date;
  location: string;
  meetLink: string;
  audience: Audience;
  customMemberIds: string[];
  countsTowardStats: boolean;
  presentThresholdMinutes: number | null;
};

const KIND_OPTIONS: { value: AudienceKind; label: string }[] = [
  { value: "all", label: "Everyone" },
  { value: "tiers", label: "By tier" },
  { value: "years", label: "By year" },
  { value: "project", label: "A project team" },
  { value: "custom", label: "Pick people" },
];
const TIER_OPTION_LABELS: Record<Tier, string> = {
  member: "1st years",
  core: "Co-heads",
  council: "Council",
  honorable: "Honorable",
};

function nextHalfHour(now = new Date()): Date {
  const d = new Date(now.getTime() + 24 * 3_600_000);
  d.setUTCMinutes(d.getUTCMinutes() < 30 ? 30 : 60, 0, 0);
  return d;
}

/** Create or edit a meet. Defaults follow the type; everything is re-validated on the server. */
export function MeetForm({
  initial,
  meetTypes,
  projects,
  people,
}: {
  initial?: MeetFormInitial;
  meetTypes: { key: string; label: string }[];
  projects: { id: string; title: string }[];
  people: PickPerson[];
}) {
  const editing = Boolean(initial);
  const start0 = initial?.startsAt ?? nextHalfHour();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [type, setType] = useState(initial?.type ?? meetTypes[0]?.key ?? "gbm");
  const [mode, setMode] = useState<Mode>(initial?.mode ?? "offline");
  const [startsAt, setStartsAt] = useState(toIstLocalInput(start0));
  const [endsAt, setEndsAt] = useState(
    toIstLocalInput(initial?.endsAt ?? new Date(start0.getTime() + 3_600_000)),
  );
  const [location, setLocation] = useState(initial?.location ?? "");
  const [meetLink, setMeetLink] = useState(initial?.meetLink ?? "");
  const [audience, setAudience] = useState<Audience>(
    initial?.audience ?? defaultAudienceFor(type, projects[0]?.id),
  );
  const [audienceTouched, setAudienceTouched] = useState(editing);
  const [customIds, setCustomIds] = useState<string[]>(initial?.customMemberIds ?? []);
  const [counts, setCounts] = useState(initial?.countsTowardStats ?? true);
  const [threshold, setThreshold] = useState(initial?.presentThresholdMinutes?.toString() ?? "");
  const [notifyAudience, setNotifyAudience] = useState(true);

  const create = useAction(createMeet);
  const update = useAction(updateMeet);
  const { run, pending, errorFor } = editing ? update : create;
  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const selected = useMemo(() => new Set(customIds), [customIds]);

  function changeType(next: string) {
    setType(next);
    if (!audienceTouched) setAudience(defaultAudienceFor(next, projects[0]?.id));
  }

  function changeStart(next: string) {
    const prevStart = wallMs(startsAt);
    const prevEnd = wallMs(endsAt);
    const nextStart = wallMs(next);
    setStartsAt(next);
    // Keep the same length when the start moves.
    if (prevStart !== null && prevEnd !== null && nextStart !== null)
      setEndsAt(fromWallMs(nextStart + (prevEnd - prevStart)));
  }

  function changeKind(kind: AudienceKind) {
    setAudienceTouched(true);
    if (kind === "all") setAudience({ kind: "all" });
    else if (kind === "tiers") setAudience({ kind: "tiers", tiers: ["council"] });
    else if (kind === "years") setAudience({ kind: "years", years: [1] });
    else if (kind === "project")
      setAudience(projects[0] ? { kind: "project", projectId: projects[0].id } : { kind: "custom" });
    else setAudience({ kind: "custom" });
  }

  const lengthMin = Math.max(0, ((wallMs(endsAt) ?? 0) - (wallMs(startsAt) ?? 0)) / 60_000) || 60;
  const defaultThreshold = Math.ceil(Math.max(10, lengthMin / 2));

  return (
    <form
      className="flex max-w-2xl flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          {
            meetId: initial?.id,
            title,
            description,
            type,
            mode,
            startsAt,
            endsAt,
            location,
            meetLink,
            audience,
            customMemberIds: audience.kind === "custom" ? customIds : [],
            countsTowardStats: counts,
            presentThresholdMinutes: mode !== "offline" && threshold.trim() ? Number(threshold) : null,
            notify: notifyAudience,
          },
          {
            success: editing ? "Saved." : "Meet scheduled. The audience has been told.",
            redirectTo: (d) => `/meets/${d.meetId}`,
          },
        );
      }}
    >
      <Field label="Title" htmlFor="mf-title" error={errorFor("title")}>
        <Input
          id="mf-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Workshop: PyTorch from scratch"
          maxLength={120}
        />
      </Field>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <Field label="Type" htmlFor="mf-type" error={errorFor("type")}>
          <Select id="mf-type" value={type} onChange={(e) => changeType(e.target.value)}>
            {meetTypes.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Where" error={errorFor("mode")}>
          <Segmented
            label="Mode"
            value={mode}
            onValueChange={setMode}
            className="w-full"
            options={[
              { value: "offline", label: "In person" },
              { value: "online", label: "Online" },
              { value: "hybrid", label: "Hybrid" },
            ]}
          />
        </Field>
      </div>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <Field label="Starts (IST)" htmlFor="mf-start" error={errorFor("startsAt")}>
          <Input
            id="mf-start"
            type="datetime-local"
            value={startsAt}
            onChange={(e) => changeStart(e.target.value)}
          />
        </Field>
        <Field label="Ends (IST)" htmlFor="mf-end" error={errorFor("endsAt")}>
          <Input
            id="mf-end"
            type="datetime-local"
            value={endsAt}
            min={startsAt}
            onChange={(e) => setEndsAt(e.target.value)}
          />
        </Field>
      </div>

      {mode !== "online" ? (
        <Field label="Venue" htmlFor="mf-location" error={errorFor("location")}>
          <Input
            id="mf-location"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="SPS-12, Science block"
            maxLength={200}
          />
        </Field>
      ) : null}
      {mode !== "offline" ? (
        <Field
          label="Meet link"
          htmlFor="mf-link"
          optional
          error={errorFor("meetLink")}
          hint="You can add it later."
        >
          <Input
            id="mf-link"
            inputMode="url"
            value={meetLink}
            onChange={(e) => setMeetLink(e.target.value)}
            placeholder="https://meet.google.com/abc-defg-hij"
          />
        </Field>
      ) : null}

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-medium text-fg">Who&apos;s expected</legend>
        <div
          className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0"
          role="radiogroup"
          aria-label="Audience"
        >
          {KIND_OPTIONS.filter((k) => k.value !== "project" || projects.length > 0).map((k) => (
            <button
              key={k.value}
              type="button"
              role="radio"
              aria-checked={audience.kind === k.value}
              onClick={() => changeKind(k.value)}
              className={cn(
                "inline-flex h-11 shrink-0 items-center rounded-full border px-4 text-sm font-medium transition-colors",
                audience.kind === k.value
                  ? "border-fg bg-fg text-bg"
                  : "border-border bg-surface text-fg-muted hover:border-border-strong hover:text-fg",
              )}
            >
              {k.label}
            </button>
          ))}
        </div>
        {audience.kind === "tiers" ? (
          <ToggleChips
            label="Tiers"
            options={TIERS.map((t) => ({ value: t, label: TIER_OPTION_LABELS[t] }))}
            selected={audience.tiers}
            onChange={(tiers) => tiers.length && setAudience({ kind: "tiers", tiers: tiers as Tier[] })}
          />
        ) : null}
        {audience.kind === "years" ? (
          <ToggleChips
            label="Years"
            options={[1, 2, 3, 4].map((y) => ({
              value: String(y),
              label: `${y}${["st", "nd", "rd", "th"][y - 1]} year`,
            }))}
            selected={audience.years.map(String)}
            onChange={(years) => years.length && setAudience({ kind: "years", years: years.map(Number) })}
          />
        ) : null}
        {audience.kind === "project" ? (
          <Select
            aria-label="Project"
            value={audience.projectId}
            onChange={(e) => setAudience({ kind: "project", projectId: e.target.value })}
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </Select>
        ) : null}
        {audience.kind === "custom" ? (
          <div className="flex flex-col gap-3">
            {customIds.length ? (
              <ul className="flex flex-wrap gap-2" aria-label="Picked people">
                {customIds.map((id) => {
                  const p = peopleById.get(id);
                  return (
                    <li
                      key={id}
                      className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-surface pr-1 pl-1.5 text-sm"
                    >
                      <Avatar name={p?.name ?? "?"} src={p?.avatarUrl} size="xs" />
                      {p?.name ?? "Unknown"}
                      <button
                        type="button"
                        aria-label={`Remove ${p?.name ?? "person"}`}
                        onClick={() => setCustomIds(customIds.filter((x) => x !== id))}
                        className="flex size-7 items-center justify-center rounded-full text-fg-subtle hover:bg-surface-sunken hover:text-fg"
                      >
                        <X className="size-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            <MemberPicker
              people={people}
              exclude={selected}
              onPick={(p) => setCustomIds([...customIds, p.id])}
              placeholder="Add people by name"
            />
            {errorFor("customMemberIds") ? (
              <p role="alert" className="text-sm text-danger">
                {errorFor("customMemberIds")}
              </p>
            ) : null}
          </div>
        ) : null}
        <p className="text-sm text-fg-subtle">
          Alumni are never expected. People who join later aren&apos;t marked absent for this meet.
        </p>
      </fieldset>

      <Field label="What's it about" htmlFor="mf-desc" optional error={errorFor("description")}>
        <Textarea
          id="mf-desc"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Agenda, what to bring, prep links."
          rows={4}
        />
      </Field>

      <div className="divide-y divide-border rounded-xl border border-border bg-surface px-4">
        <SwitchRow
          id="mf-counts"
          label="Counts toward attendance stats"
          description="Turn off for optional socials."
          checked={counts}
          onCheckedChange={setCounts}
        />
        <SwitchRow
          id="mf-notify"
          label={editing ? "Tell the audience if the time changes" : "Tell the audience"}
          description={type === "gbm" ? "In-app, plus an email for GBMs." : "In-app notification."}
          checked={notifyAudience}
          onCheckedChange={setNotifyAudience}
        />
      </div>

      {mode !== "offline" ? (
        <Field
          label="Count as present after (minutes)"
          htmlFor="mf-threshold"
          optional
          error={errorFor("presentThresholdMinutes")}
          hint={`Leave empty for the default: ${defaultThreshold} min for this length. Used with the Meet attendance report.`}
        >
          <Input
            id="mf-threshold"
            type="number"
            inputMode="numeric"
            min={0}
            max={600}
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
            placeholder={String(defaultThreshold)}
            className="w-32"
          />
        </Field>
      ) : null}

      <div className="sticky bottom-20 z-10 -mx-4 border-t border-border bg-bg/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 lg:bottom-0">
        <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto">
          {pending ? "Saving…" : editing ? "Save changes" : "Schedule meet"}
        </Button>
      </div>
    </form>
  );
}

/** datetime-local values are IST wall-clock times; do arithmetic on them without any time zone. */
function wallMs(local: string): number | null {
  const m = local.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])) : null;
}

function fromWallMs(ms: number): string {
  return new Date(ms).toISOString().slice(0, 16);
}

function ToggleChips({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: { value: string; label: string }[];
  selected: readonly string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = selected.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? selected.filter((s) => s !== o.value) : [...selected, o.value])}
            className={cn(
              "inline-flex h-11 items-center rounded-lg border px-4 text-sm font-medium transition-colors",
              on
                ? "border-accent bg-accent-soft text-accent-ink"
                : "border-border bg-surface text-fg-muted hover:border-border-strong",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
