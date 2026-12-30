"use client";
import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { RESOURCE_TYPE_LABELS, RESOURCE_TYPES, type ResourceType } from "@/lib/schemas/resources";
import { useAction } from "@/lib/use-action";
import { isValidUrl } from "@/lib/validation";
import { checkResourceLink, suggestResource, updateResource } from "@/server/actions/resources";
import type { DuplicateResource } from "@/server/data/resources";

export type ResourceDraft = {
  url: string;
  title: string;
  type: ResourceType | "";
  topic: string;
  description: string;
  note: string;
};

export const EMPTY_RESOURCE: ResourceDraft = {
  url: "",
  title: "",
  type: "",
  topic: "",
  description: "",
  note: "",
};

/**
 * Suggest or edit a resource (module 05). URL first: we warn about duplicates and prefill the
 * title from the page. Reviewers' suggestions publish straight away; everyone else's go to review.
 */
export function ResourceForm({
  mode,
  id,
  initial = EMPTY_RESOURCE,
  topics,
  autoPublish,
}: {
  mode: "create" | "edit";
  id?: string;
  initial?: ResourceDraft;
  topics: string[];
  autoPublish: boolean;
}) {
  const [d, setD] = useState<ResourceDraft>(initial);
  const [duplicate, setDuplicate] = useState<DuplicateResource | null>(null);
  const [prefilled, setPrefilled] = useState(false);
  const [checking, startChecking] = useTransition();
  const lastChecked = useRef(initial.url);
  const create = useAction(suggestResource);
  const update = useAction(updateResource);
  const pending = create.pending || update.pending;
  const errorFor = (field: string) => (mode === "create" ? create.errorFor(field) : update.errorFor(field));
  const set = <K extends keyof ResourceDraft>(k: K, v: ResourceDraft[K]) => setD((x) => ({ ...x, [k]: v }));
  // Keep an old topic selectable when editing, even if it was removed from the list.
  const topicOptions = d.topic && !topics.includes(d.topic) ? [d.topic, ...topics] : topics;

  function checkUrl(url: string) {
    const trimmed = url.trim();
    if (!isValidUrl(trimmed) || trimmed === lastChecked.current) return;
    lastChecked.current = trimmed;
    startChecking(async () => {
      const res = await checkResourceLink({ url: trimmed });
      if (!res.ok) return;
      const dup = res.data.duplicate;
      setDuplicate(dup && !(dup.kind === "visible" && dup.id === id) ? dup : null);
      const title = res.data.preview?.title;
      if (title) {
        setD((x) => (x.title ? x : { ...x, title }));
        setPrefilled((p) => p || !d.title);
      }
    });
  }

  function submit() {
    const payload = {
      url: d.url,
      title: d.title,
      type: d.type as ResourceType,
      topic: d.topic,
      description: d.description || undefined,
      note: d.note || undefined,
    };
    if (mode === "create") {
      void create.run(payload, {
        success: (data) =>
          data.published
            ? "Published. Everyone in AIMS can now see this resource."
            : "Thanks! Your suggestion is in, pending review.",
        redirectTo: (data) => `/resources/${data.id}`,
      });
    } else if (id) {
      void update.run({ ...payload, id }, { success: "Saved.", redirectTo: `/resources/${id}` });
    }
  }

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {mode === "create" ? (
        <p className="rounded-xl bg-surface-sunken px-4 py-3 text-sm text-fg-muted">
          {autoPublish
            ? "You're a reviewer, so this goes straight into the library."
            : "A reviewer takes a quick look before it goes into the library. You'll get a notification either way."}
        </p>
      ) : null}

      <Field
        label="Link"
        htmlFor="rs-url"
        error={errorFor("url")}
        hint={checking ? "Checking the link…" : "Paste it first. We'll grab the title."}
      >
        <Input
          id="rs-url"
          inputMode="url"
          autoComplete="url"
          placeholder="https://"
          autoFocus={mode === "create"}
          value={d.url}
          onChange={(e) => set("url", e.target.value)}
          onBlur={(e) => checkUrl(e.target.value)}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData("text");
            if (pasted) setTimeout(() => checkUrl(pasted), 0);
          }}
          aria-invalid={!!errorFor("url")}
        />
      </Field>

      {duplicate ? (
        <div
          role="status"
          className="flex gap-3 rounded-xl border border-warning/40 bg-warning-soft p-4 text-sm"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          {duplicate.kind === "visible" ? (
            <p>
              {duplicate.reviewStatus === "published" ? "Already in the library: " : "Already suggested: "}
              <Link href={`/resources/${duplicate.id}`} className="font-medium underline underline-offset-2">
                {duplicate.title}
              </Link>
              .
            </p>
          ) : (
            <p>Someone has already suggested this link. It&apos;s waiting for review.</p>
          )}
        </div>
      ) : null}

      <Field
        label="Title"
        htmlFor="rs-title"
        error={errorFor("title")}
        hint={prefilled ? "Filled in from the page. Edit it if it's off." : undefined}
      >
        <Input
          id="rs-title"
          value={d.title}
          maxLength={160}
          onChange={(e) => set("title", e.target.value)}
          aria-invalid={!!errorFor("title")}
        />
      </Field>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <Field label="Type" htmlFor="rs-type" error={errorFor("type")}>
          <Select
            id="rs-type"
            value={d.type}
            onChange={(e) => set("type", e.target.value as ResourceType)}
            aria-invalid={!!errorFor("type")}
          >
            <option value="" disabled>
              Choose a type
            </option>
            {RESOURCE_TYPES.map((t) => (
              <option key={t} value={t}>
                {RESOURCE_TYPE_LABELS[t]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Topic" htmlFor="rs-topic" error={errorFor("topic")}>
          <Select
            id="rs-topic"
            value={d.topic}
            onChange={(e) => set("topic", e.target.value)}
            aria-invalid={!!errorFor("topic")}
          >
            <option value="" disabled>
              Choose a topic
            </option>
            {topicOptions.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <Field
        label="What it is"
        htmlFor="rs-desc"
        optional
        error={errorFor("description")}
        hint="One or two lines. Shows on the card."
      >
        <Textarea
          id="rs-desc"
          value={d.description}
          maxLength={600}
          onChange={(e) => set("description", e.target.value)}
        />
      </Field>

      <Field
        label="Why it's useful"
        htmlFor="rs-note"
        optional
        error={errorFor("note")}
        hint="Your take: who it's for, what to skip, what clicked for you."
      >
        <Textarea id="rs-note" value={d.note} maxLength={400} onChange={(e) => set("note", e.target.value)} />
      </Field>

      <div className="sticky bottom-20 z-10 -mx-4 border-t border-border bg-bg/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 lg:bottom-0">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending
            ? "Saving…"
            : mode === "edit"
              ? "Save changes"
              : autoPublish
                ? "Publish"
                : "Send for review"}
        </Button>
      </div>
    </form>
  );
}
