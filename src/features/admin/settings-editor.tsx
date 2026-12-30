"use client";
import { Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardSection } from "@/components/ui/card";
import { ChipInput } from "@/components/ui/chip-input";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { SwitchRow } from "@/components/ui/switch";
import { formatDate } from "@/lib/dates";
import type { EditableSettingKey, Settings } from "@/lib/settings";
import { useAction } from "@/lib/use-action";
import { updateSetting } from "@/server/actions/admin";

type Updated = Partial<Record<string, { at: Date; byName: string | null }>>;

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** One card per setting, each saved on its own, so a typo in one never blocks another. */
export function SettingsEditor({ values, updated }: { values: Settings; updated: Updated }) {
  return (
    <div className="flex flex-col gap-4">
      <EmailCard value={values.emailEnabled} updated={updated.emailEnabled} />
      {/* Keyed by the saved value: after a save, the card restarts from what the server stored. */}
      <RolloverCard
        key={JSON.stringify(values.rollover)}
        value={values.rollover}
        updated={updated.rollover}
      />
      <AttendanceCard
        key={JSON.stringify([values.presentThreshold, values.excuseWindowDays])}
        threshold={values.presentThreshold}
        excuseDays={values.excuseWindowDays}
        updated={updated}
      />
      <MeetTypesCard
        key={JSON.stringify(values.meetTypes)}
        value={values.meetTypes}
        updated={updated.meetTypes}
      />
      <TopicsCard
        key={JSON.stringify(values.resourceTopics)}
        value={values.resourceTopics}
        updated={updated.resourceTopics}
      />
      <RollNoCard key={values.rollNoPattern} value={values.rollNoPattern} updated={updated.rollNoPattern} />
    </div>
  );
}

function useSetting() {
  const act = useAction(updateSetting);
  const save = (key: EditableSettingKey, value: unknown, success = "Saved.") =>
    act.run({ key, value }, { success });
  return { save, pending: act.pending, error: act.errorFor("value") };
}

function SettingCard({
  title,
  description,
  updated,
  children,
}: {
  title: string;
  description: ReactNode;
  updated?: { at: Date; byName: string | null };
  children: ReactNode;
}) {
  return (
    <Card>
      <CardSection className="flex flex-col gap-4">
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="mt-1 text-sm text-pretty text-fg-muted">{description}</p>
          {updated ? (
            <p className="mt-1 text-xs text-fg-subtle">
              Changed {formatDate(updated.at)}
              {updated.byName ? ` by ${updated.byName}` : ""}
            </p>
          ) : null}
        </div>
        {children}
      </CardSection>
    </Card>
  );
}

function SaveRow({ pending, dirty }: { pending: boolean; dirty: boolean }) {
  return (
    <div>
      <Button type="submit" variant="secondary" disabled={pending || !dirty}>
        Save
      </Button>
    </div>
  );
}

function EmailCard({ value, updated }: { value: boolean; updated?: { at: Date; byName: string | null } }) {
  const { save, pending } = useSetting();
  return (
    <SettingCard
      title="Email"
      description="The master switch for every email the app sends: digests, reminders and immediate alerts. In-app notifications keep working."
      updated={updated}
    >
      <div className="rounded-lg border border-border px-3">
        <SwitchRow
          id="setting-email"
          label="Send emails"
          description={value ? "On. People get what their preferences allow." : "Off. Nobody gets any email."}
          checked={value}
          disabled={pending}
          onCheckedChange={(v) => void save("emailEnabled", v, v ? "Emails are on." : "Emails are off.")}
        />
      </div>
    </SettingCard>
  );
}

function RolloverCard({
  value,
  updated,
}: {
  value: Settings["rollover"];
  updated?: { at: Date; byName: string | null };
}) {
  const { save, pending, error } = useSetting();
  const [month, setMonth] = useState(String(value.month));
  const [day, setDay] = useState(String(value.day));
  const dirty = Number(month) !== value.month || Number(day) !== value.day;
  return (
    <SettingCard
      title="Academic year rollover"
      description="The day everyone moves up a year: tiers recompute, final-years become alumni, and role grants set to “until rollover” end at midnight IST."
      updated={updated}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void save("rollover", { month: Number(month), day: Number(day) });
        }}
      >
        <div className="grid grid-cols-[1fr_6rem] gap-3">
          <Field label="Month" htmlFor="rollover-month">
            <Select id="rollover-month" value={month} onChange={(e) => setMonth(e.target.value)}>
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Day" htmlFor="rollover-day">
            <Input
              id="rollover-day"
              inputMode="numeric"
              value={day}
              onChange={(e) => setDay(e.target.value)}
            />
          </Field>
        </div>
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        <SaveRow pending={pending} dirty={dirty} />
      </form>
    </SettingCard>
  );
}

function AttendanceCard({
  threshold,
  excuseDays,
  updated,
}: {
  threshold: Settings["presentThreshold"];
  excuseDays: number;
  updated: Updated;
}) {
  const t = useSetting();
  const x = useSetting();
  const [minMinutes, setMinMinutes] = useState(String(threshold.minMinutes));
  const [pct, setPct] = useState(String(Math.round(threshold.fraction * 100)));
  const [days, setDays] = useState(String(excuseDays));
  const tDirty =
    Number(minMinutes) !== threshold.minMinutes || Number(pct) !== Math.round(threshold.fraction * 100);
  return (
    <SettingCard
      title="Attendance"
      description="Default for online meets: someone counts as present if they stay at least this many minutes and at least this share of the meet (C11). A meet can set its own."
      updated={updated.presentThreshold ?? updated.excuseWindowDays}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void t.save("presentThreshold", { minMinutes: Number(minMinutes), fraction: Number(pct) / 100 });
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label="Minutes" htmlFor="att-min">
            <Input
              id="att-min"
              inputMode="numeric"
              value={minMinutes}
              onChange={(e) => setMinMinutes(e.target.value)}
            />
          </Field>
          <Field label="Share of meet (%)" htmlFor="att-pct">
            <Input id="att-pct" inputMode="numeric" value={pct} onChange={(e) => setPct(e.target.value)} />
          </Field>
        </div>
        {t.error ? (
          <p role="alert" className="text-sm text-danger">
            {t.error}
          </p>
        ) : null}
        <SaveRow pending={t.pending} dirty={tDirty} />
      </form>
      <form
        className="flex flex-col gap-4 border-t border-border pt-4"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void x.save("excuseWindowDays", Number(days));
        }}
      >
        <Field
          label="Excuse window (days)"
          htmlFor="att-excuse"
          error={x.error}
          hint="How long after a meet someone can still send an excuse."
        >
          <Input
            id="att-excuse"
            inputMode="numeric"
            className="w-24"
            value={days}
            onChange={(e) => setDays(e.target.value)}
          />
        </Field>
        <SaveRow pending={x.pending} dirty={Number(days) !== excuseDays} />
      </form>
    </SettingCard>
  );
}

const typeKey = (label: string) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^(\d)/, "t_$1")
    .slice(0, 30);

function MeetTypesCard({
  value,
  updated,
}: {
  value: Settings["meetTypes"];
  updated?: { at: Date; byName: string | null };
}) {
  const { save, pending, error } = useSetting();
  const existing = new Set(value.map((t) => t.key));
  const [rows, setRows] = useState(value.map((t) => ({ ...t })));
  const dirty = JSON.stringify(rows) !== JSON.stringify(value);
  const withKeys = rows.map((r) => (existing.has(r.key) ? r : { ...r, key: typeKey(r.label) }));
  return (
    <SettingCard
      title="Meet types"
      description="The choices when someone creates a meet. Renaming is safe; removing one doesn't change meets that already use it."
      updated={updated}
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void save("meetTypes", withKeys);
        }}
      >
        <ul className="flex flex-col gap-2">
          {rows.map((r, i) => (
            <li key={i} className="flex items-center gap-2">
              <label htmlFor={`meet-type-${i}`} className="sr-only">
                Meet type {i + 1}
              </label>
              <Input
                id={`meet-type-${i}`}
                value={r.label}
                onChange={(e) =>
                  setRows((cur) => cur.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))
                }
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove ${r.label || "this type"}`}
                disabled={rows.length <= 1}
                onClick={() => setRows((cur) => cur.filter((_, j) => j !== i))}
              >
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="ghost"
            onClick={() => setRows((cur) => [...cur, { key: "", label: "" }])}
            disabled={rows.length >= 20}
          >
            <Plus aria-hidden />
            Add a type
          </Button>
          <Button type="submit" variant="secondary" disabled={pending || !dirty}>
            Save
          </Button>
        </div>
      </form>
    </SettingCard>
  );
}

function TopicsCard({ value, updated }: { value: string[]; updated?: { at: Date; byName: string | null } }) {
  const { save, pending, error } = useSetting();
  const [topics, setTopics] = useState(value);
  const dirty = JSON.stringify(topics) !== JSON.stringify(value);
  return (
    <SettingCard
      title="Resource topics"
      description="The topics people file resources under. Keep the list short enough to scan."
      updated={updated}
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void save("resourceTopics", topics);
        }}
      >
        <label htmlFor="topics" className="sr-only">
          Resource topics
        </label>
        <ChipInput
          id="topics"
          value={topics}
          onChange={setTopics}
          max={50}
          placeholder="Add a topic and press Enter"
          invalid={Boolean(error)}
        />
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        <SaveRow pending={pending} dirty={dirty} />
      </form>
    </SettingCard>
  );
}

function RollNoCard({ value, updated }: { value: string; updated?: { at: Date; byName: string | null } }) {
  const { save, pending, error } = useSetting();
  const [pattern, setPattern] = useState(value);
  const [sample, setSample] = useState("");
  let verdict: string | null = null;
  if (sample.trim()) {
    try {
      verdict = new RegExp(pattern).test(sample) ? "Matches." : "Doesn't match.";
    } catch {
      verdict = "The pattern isn't valid.";
    }
  }
  return (
    <SettingCard
      title="Roll number pattern"
      description="A regular expression for spotting roll numbers in imported attendance and in the roster import."
      updated={updated}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void save("rollNoPattern", pattern);
        }}
      >
        <Field label="Pattern" htmlFor="rollno-pattern" error={error}>
          <Input
            id="rollno-pattern"
            className="font-mono"
            spellCheck={false}
            autoCapitalize="none"
            value={pattern}
            onChange={(e) => setPattern(e.target.value)}
          />
        </Field>
        <Field
          label="Try one"
          htmlFor="rollno-sample"
          optional
          hint={verdict ?? "Type a roll number to test the pattern."}
        >
          <Input
            id="rollno-sample"
            value={sample}
            onChange={(e) => setSample(e.target.value)}
            placeholder="2K22/CO/123"
          />
        </Field>
        <SaveRow pending={pending} dirty={pattern !== value} />
      </form>
    </SettingCard>
  );
}
