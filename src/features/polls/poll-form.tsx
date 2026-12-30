"use client";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { toIstLocalInput } from "@/lib/dates";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";
import { createPoll } from "@/server/actions/polls";
import type { SimpleAudience } from "./audience";
import { AudiencePicker } from "./audience-picker";
import {
  MAX_POLL_OPTIONS,
  RESULTS_VISIBILITY,
  RESULTS_VISIBILITY_LABELS,
  type ResultsVisibility,
} from "./schema";

const DAY = 86_400_000;

/** Create a poll: question, 2–10 options, when results show, who's asked, and an optional deadline. */
export function PollForm({ now }: { now: string }) {
  const [question, setQuestion] = useState("");
  const [description, setDescription] = useState("");
  const [options, setOptions] = useState<string[]>(["", ""]);
  const [visibility, setVisibility] = useState<ResultsVisibility>("after_vote");
  const [audience, setAudience] = useState<SimpleAudience>({ kind: "all" });
  const [closesAt, setClosesAt] = useState("");
  const { run, pending, errorFor, fieldErrors } = useAction(createPoll);
  const nowMs = new Date(now).getTime();

  const presets = [
    { label: "Tomorrow", ms: DAY },
    { label: "In 3 days", ms: 3 * DAY },
    { label: "In a week", ms: 7 * DAY },
  ];

  return (
    <form
      className="flex max-w-2xl flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          {
            question,
            description: description || undefined,
            options,
            resultsVisibility: visibility,
            audience,
            closesAt: closesAt || undefined,
          },
          { success: "Poll's live. Everyone it's for just got a ping.", redirectTo: (d) => `/polls/${d.id}` },
        );
      }}
    >
      <Field label="Question" htmlFor="poll-question" error={errorFor("question")}>
        <Input
          id="poll-question"
          value={question}
          maxLength={200}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Which day works for the RAG workshop?"
          autoFocus
        />
      </Field>

      <Field label="Context" htmlFor="poll-description" optional error={errorFor("description")}>
        <Textarea
          id="poll-description"
          value={description}
          maxLength={2000}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Anything people should know before voting."
        />
      </Field>

      <Field label="Options" error={errorFor("options")} hint="Each one should be different. Up to ten.">
        <ol className="flex flex-col gap-2">
          {options.map((o, i) => (
            <li key={i} className="flex gap-2">
              <span
                className="tabular flex h-11 w-7 shrink-0 items-center justify-center text-sm text-fg-subtle"
                aria-hidden
              >
                {i + 1}
              </span>
              <Input
                aria-label={`Option ${i + 1}`}
                value={o}
                maxLength={120}
                onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))}
                aria-invalid={!!fieldErrors.options}
              />
              {options.length > 2 ? (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove option ${i + 1}`}
                  onClick={() => setOptions(options.filter((_, j) => j !== i))}
                >
                  <X />
                </Button>
              ) : null}
            </li>
          ))}
        </ol>
        {options.length < MAX_POLL_OPTIONS ? (
          <Button variant="secondary" className="self-start" onClick={() => setOptions([...options, ""])}>
            <Plus /> Add an option
          </Button>
        ) : null}
      </Field>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Show results</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {RESULTS_VISIBILITY.map((v) => (
            <label
              key={v}
              className={cn(
                "flex cursor-pointer flex-col gap-1 rounded-xl border p-4 transition-colors",
                visibility === v
                  ? "border-accent bg-accent-soft/50"
                  : "border-border bg-surface hover:border-border-strong",
              )}
            >
              <span className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="radio"
                  name="visibility"
                  value={v}
                  checked={visibility === v}
                  onChange={() => setVisibility(v)}
                  className="size-4 accent-[var(--accent)]"
                />
                {RESULTS_VISIBILITY_LABELS[v].label}
              </span>
              <span className="text-sm text-fg-subtle">{RESULTS_VISIBILITY_LABELS[v].hint}</span>
            </label>
          ))}
        </div>
        <p className="text-sm text-fg-subtle">
          You and poll managers always see live counts. Nobody ever sees who voted for what.
        </p>
      </fieldset>

      <Field label="Who's asked" error={errorFor("audience")}>
        <AudiencePicker value={audience} onChange={setAudience} />
      </Field>

      <Field
        label="Closes"
        htmlFor="poll-closes"
        optional
        error={errorFor("closesAt")}
        hint="Leave empty to close it by hand. Times are IST."
      >
        <Input
          id="poll-closes"
          type="datetime-local"
          value={closesAt}
          min={toIstLocalInput(nowMs)}
          onChange={(e) => setClosesAt(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          {presets.map((p) => (
            <Button
              key={p.label}
              variant="secondary"
              onClick={() => setClosesAt(toIstLocalInput(nowMs + p.ms))}
            >
              {p.label}
            </Button>
          ))}
          {closesAt ? (
            <Button variant="ghost" onClick={() => setClosesAt("")}>
              No deadline
            </Button>
          ) : null}
        </div>
      </Field>

      <div className="sticky bottom-20 z-10 -mx-4 border-t border-border bg-bg/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 lg:bottom-0">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? "Posting…" : "Post poll"}
        </Button>
      </div>
    </form>
  );
}
