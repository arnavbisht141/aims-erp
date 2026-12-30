"use client";
import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { ChipInput } from "@/components/ui/chip-input";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { formatDate } from "@/lib/dates";
import {
  ELIGIBLE_YEARS,
  LOCATION_KINDS,
  LOCATION_LABELS,
  OPPORTUNITY_TYPE_LABELS,
  OPPORTUNITY_TYPES,
  type LocationKind,
  type OpportunityType,
} from "@/lib/schemas/opportunities";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";
import { isValidUrl } from "@/lib/validation";
import { checkOpportunityLink, createOpportunity, updateOpportunity } from "@/server/actions/opportunities";

export type OpportunityDraft = {
  link: string;
  title: string;
  organisation: string;
  type: OpportunityType | "";
  /** YYYY-MM-DD in IST, or "" for rolling. */
  deadline: string;
  locationKind: LocationKind;
  locationText: string;
  eligibleYears: number[];
  eligibilityText: string;
  stipendText: string;
  descriptionMd: string;
  tags: string[];
};

export const EMPTY_DRAFT: OpportunityDraft = {
  link: "",
  title: "",
  organisation: "",
  type: "",
  deadline: "",
  locationKind: "remote",
  locationText: "",
  eligibleYears: [],
  eligibilityText: "",
  stipendText: "",
  descriptionMd: "",
  tags: [],
};

type Duplicate = { id: string; title: string; organisation: string; createdAt: Date };

/**
 * Post or edit an opportunity (module 04). Link first: on blur we check for the same link in the
 * last 60 days and fetch the page title server-side to prefill the empty fields.
 */
export function OpportunityForm({
  mode,
  id,
  initial = EMPTY_DRAFT,
  tagSuggestions,
  today,
}: {
  mode: "create" | "edit";
  id?: string;
  initial?: OpportunityDraft;
  tagSuggestions: string[];
  /** Today's IST date (YYYY-MM-DD), computed on the server, for the date picker's minimum. */
  today: string;
}) {
  const [d, setD] = useState<OpportunityDraft>(initial);
  const [duplicate, setDuplicate] = useState<Duplicate | null>(null);
  const [prefilled, setPrefilled] = useState<{ title: boolean; organisation: boolean }>({
    title: false,
    organisation: false,
  });
  const [checking, startChecking] = useTransition();
  const lastChecked = useRef(initial.link);
  const create = useAction(createOpportunity);
  const update = useAction(updateOpportunity);
  const pending = create.pending || update.pending;
  const errorFor = (field: string) => (mode === "create" ? create.errorFor(field) : update.errorFor(field));
  const set = <K extends keyof OpportunityDraft>(k: K, v: OpportunityDraft[K]) =>
    setD((x) => ({ ...x, [k]: v }));

  function checkLink(link: string) {
    const trimmed = link.trim();
    if (!isValidUrl(trimmed) || trimmed === lastChecked.current) return;
    lastChecked.current = trimmed;
    startChecking(async () => {
      const res = await checkOpportunityLink({ link: trimmed });
      if (!res.ok) return; // a failed check never blocks posting
      setDuplicate(res.data.duplicate && res.data.duplicate.id !== id ? res.data.duplicate : null);
      const preview = res.data.preview;
      if (!preview) return;
      setD((x) => ({
        ...x,
        title: x.title || preview.title || "",
        organisation: x.organisation || preview.siteName || "",
      }));
      setPrefilled((p) => ({
        title: p.title || (!d.title && !!preview.title),
        organisation: p.organisation || (!d.organisation && !!preview.siteName),
      }));
    });
  }

  function submit() {
    const payload = {
      link: d.link,
      title: d.title,
      organisation: d.organisation,
      type: d.type as OpportunityType,
      deadline: d.deadline || undefined,
      locationKind: d.locationKind,
      locationText: d.locationText || undefined,
      eligibleYears: d.eligibleYears,
      eligibilityText: d.eligibilityText || undefined,
      stipendText: d.stipendText || undefined,
      descriptionMd: d.descriptionMd,
      tags: d.tags,
    };
    if (mode === "create") {
      void create.run(payload, {
        success: "Posted. Thanks for sharing.",
        redirectTo: (data) => `/opportunities/${data.id}`,
      });
    } else if (id) {
      void update.run({ ...payload, id }, { success: "Saved.", redirectTo: `/opportunities/${id}` });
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
      <Field
        label="Link"
        htmlFor="op-link"
        error={errorFor("link")}
        hint={checking ? "Checking the link…" : "Paste it first. We'll try to fill in the title for you."}
      >
        <Input
          id="op-link"
          inputMode="url"
          autoComplete="url"
          placeholder="https://"
          autoFocus={mode === "create"}
          value={d.link}
          onChange={(e) => set("link", e.target.value)}
          onBlur={(e) => checkLink(e.target.value)}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData("text");
            if (pasted) setTimeout(() => checkLink(pasted), 0);
          }}
          aria-invalid={!!errorFor("link")}
        />
      </Field>

      {duplicate ? (
        <div
          role="status"
          className="flex gap-3 rounded-xl border border-warning/40 bg-warning-soft p-4 text-sm"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <p className="text-fg">
            This link was posted on {formatDate(duplicate.createdAt)}:{" "}
            <Link
              href={`/opportunities/${duplicate.id}`}
              className="font-medium underline underline-offset-2"
            >
              {duplicate.title}
            </Link>
            . Still worth posting if it&apos;s a different role or round.
          </p>
        </div>
      ) : null}

      <Field
        label="Title"
        htmlFor="op-title"
        error={errorFor("title")}
        hint={prefilled.title ? "Filled in from the page. Edit it if it's off." : undefined}
      >
        <Input
          id="op-title"
          value={d.title}
          maxLength={140}
          onChange={(e) => set("title", e.target.value)}
          placeholder="ML research intern, summer 2027"
          aria-invalid={!!errorFor("title")}
        />
      </Field>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <Field
          label="Organisation"
          htmlFor="op-org"
          error={errorFor("organisation")}
          hint={prefilled.organisation ? "From the page. Check it." : undefined}
        >
          <Input
            id="op-org"
            value={d.organisation}
            maxLength={100}
            onChange={(e) => set("organisation", e.target.value)}
            placeholder="Company, lab or host"
            aria-invalid={!!errorFor("organisation")}
          />
        </Field>
        <Field label="Type" htmlFor="op-type" error={errorFor("type")}>
          <Select
            id="op-type"
            value={d.type}
            onChange={(e) => set("type", e.target.value as OpportunityType)}
            aria-invalid={!!errorFor("type")}
          >
            <option value="" disabled>
              Choose a type
            </option>
            {OPPORTUNITY_TYPES.map((t) => (
              <option key={t} value={t}>
                {OPPORTUNITY_TYPE_LABELS[t]}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <Field
        label="Deadline"
        htmlFor="op-deadline"
        optional
        error={errorFor("deadline")}
        hint="Leave it empty if applications are rolling."
      >
        <Input
          id="op-deadline"
          type="date"
          min={mode === "create" ? today : undefined}
          value={d.deadline}
          onChange={(e) => set("deadline", e.target.value)}
          aria-invalid={!!errorFor("deadline")}
        />
      </Field>

      <Field label="Where" error={errorFor("locationKind") ?? errorFor("locationText")}>
        <div className="flex flex-col gap-3">
          <Segmented
            label="Where"
            value={d.locationKind}
            onValueChange={(v) => set("locationKind", v)}
            options={LOCATION_KINDS.map((k) => ({ value: k, label: LOCATION_LABELS[k] }))}
            className="w-full sm:w-auto sm:self-start"
          />
          {d.locationKind !== "remote" ? (
            <Input
              aria-label="City"
              value={d.locationText}
              maxLength={100}
              onChange={(e) => set("locationText", e.target.value)}
              placeholder="City, e.g. Bengaluru"
            />
          ) : null}
        </div>
      </Field>

      <Field label="Who can apply" hint="Leave all years off if anyone can apply.">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Eligible years">
            {ELIGIBLE_YEARS.map((y) => {
              const on = d.eligibleYears.includes(y);
              return (
                <button
                  key={y}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    set(
                      "eligibleYears",
                      on ? d.eligibleYears.filter((x) => x !== y) : [...d.eligibleYears, y],
                    )
                  }
                  className={cn(
                    "inline-flex h-11 items-center rounded-full border px-4 text-sm font-medium transition-colors",
                    on
                      ? "border-fg bg-fg text-bg"
                      : "border-border bg-surface text-fg-muted hover:border-border-strong hover:text-fg",
                  )}
                >
                  {["", "1st", "2nd", "3rd", "4th"][y]} year
                </button>
              );
            })}
          </div>
          <Input
            aria-label="Other eligibility"
            value={d.eligibilityText}
            maxLength={300}
            onChange={(e) => set("eligibilityText", e.target.value)}
            placeholder="Anything else, e.g. CGPA 8+, women in tech"
          />
        </div>
      </Field>

      <Field label="Stipend or prize" htmlFor="op-stipend" optional error={errorFor("stipendText")}>
        <Input
          id="op-stipend"
          value={d.stipendText}
          maxLength={100}
          onChange={(e) => set("stipendText", e.target.value)}
          placeholder="₹40k/month, ₹1L prize pool…"
        />
      </Field>

      <Field label="Tags" htmlFor="op-tags" optional hint="Helps people filter, e.g. ML, Web, Research.">
        <ChipInput
          id="op-tags"
          value={d.tags}
          onChange={(v) => set("tags", v)}
          suggestions={tagSuggestions}
          max={8}
        />
      </Field>

      <Field
        label="Details"
        htmlFor="op-desc"
        optional
        error={errorFor("descriptionMd")}
        hint="What it is, how to apply, anything worth knowing. Supports **bold**, lists and links."
      >
        <Textarea
          id="op-desc"
          value={d.descriptionMd}
          maxLength={5000}
          rows={6}
          onChange={(e) => set("descriptionMd", e.target.value)}
        />
      </Field>

      <div className="sticky bottom-20 z-10 -mx-4 border-t border-border bg-bg/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 lg:bottom-0">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending
            ? mode === "create"
              ? "Posting…"
              : "Saving…"
            : mode === "create"
              ? "Post opportunity"
              : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
