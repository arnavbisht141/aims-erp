"use client";
import { X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ChipInput } from "@/components/ui/chip-input";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { RadioCards } from "@/features/projects/form-parts";
import { COLLAB_KINDS, type CollabKind } from "@/features/projects/logic";
import { useAction } from "@/lib/use-action";
import { saveCollabPost } from "@/server/actions/collab";
import { COLLAB_KIND_HINTS, COLLAB_KIND_ICONS, COLLAB_KIND_LABELS } from "./kinds";

const COMMITMENTS = ["~3 hrs/week", "~5 hrs/week", "Weekend hackathon", "One evening a week"];

export type CollabFormInitial = {
  postId?: string;
  kind?: CollabKind;
  title?: string;
  body?: string;
  skills?: string[];
  commitment?: string | null;
  projectId?: string | null;
  opportunity?: { id: string; title: string } | null;
};

/** Post (or edit) a collab request. Works from a phone: kind, a line, the skills you want. */
export function CollabForm({
  initial = {},
  projectOptions,
  skillSuggestions,
}: {
  initial?: CollabFormInitial;
  projectOptions: { id: string; title: string }[];
  skillSuggestions: string[];
}) {
  const [kind, setKind] = useState<CollabKind>(initial.kind ?? "teammates_for_project");
  const [title, setTitle] = useState(initial.title ?? "");
  const [body, setBody] = useState(initial.body ?? "");
  const [skills, setSkills] = useState<string[]>(initial.skills ?? []);
  const [commitment, setCommitment] = useState(initial.commitment ?? "");
  const [projectId, setProjectId] = useState(initial.projectId ?? "");
  const [opportunity, setOpportunity] = useState(initial.opportunity ?? null);
  const { run, pending, errorFor } = useAction(saveCollabPost);
  const editing = !!initial.postId;

  return (
    <form
      className="flex flex-col gap-8"
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          {
            postId: initial.postId,
            kind,
            title,
            body,
            skills,
            commitment: commitment || undefined,
            projectId: projectId || null,
            opportunityId: opportunity?.id ?? null,
          },
          {
            success: editing ? "Saved." : "Posted. We'll ping you when someone's interested.",
            redirectTo: (d) => `/collab/${d.postId}`,
          },
        );
      }}
    >
      <RadioCards
        name="collab-kind"
        legend="What are you looking for?"
        value={kind}
        onChange={setKind}
        columns={2}
        options={COLLAB_KINDS.map((k) => ({
          value: k,
          label: COLLAB_KIND_LABELS[k],
          hint: COLLAB_KIND_HINTS[k],
          icon: COLLAB_KIND_ICONS[k],
        }))}
      />

      {opportunity ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3 py-2">
          <span className="min-w-0 text-sm">
            <span className="text-fg-subtle">For </span>
            <span className="font-medium">{opportunity.title}</span>
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Unlink the opportunity"
            onClick={() => setOpportunity(null)}
          >
            <X />
          </Button>
        </div>
      ) : null}

      <section className="flex flex-col gap-6">
        <Field label="In one line" htmlFor="cb-title" error={errorFor("title")}>
          <Input
            id="cb-title"
            value={title}
            maxLength={120}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Looking for a frontend person for a RAG side project"
          />
        </Field>
        <Field
          label="Details"
          htmlFor="cb-body"
          optional
          error={errorFor("body")}
          hint="What you're building, what you've got so far, who'd enjoy it."
        >
          <Textarea
            id="cb-body"
            value={body}
            maxLength={3000}
            onChange={(e) => setBody(e.target.value)}
            className="min-h-28"
          />
        </Field>
        <Field
          label="Skills you're after"
          htmlFor="cb-skills"
          optional
          error={errorFor("skills")}
          hint="People who opted in with these skills show up as suggestions."
        >
          <ChipInput
            id="cb-skills"
            value={skills}
            onChange={setSkills}
            suggestions={skillSuggestions}
            max={10}
          />
        </Field>
        <Field label="Commitment" htmlFor="cb-commit" optional error={errorFor("commitment")}>
          <Input
            id="cb-commit"
            value={commitment}
            maxLength={80}
            onChange={(e) => setCommitment(e.target.value)}
            placeholder="~5 hrs/week"
          />
          <div className="flex flex-wrap gap-2">
            {COMMITMENTS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCommitment(c)}
                aria-pressed={commitment === c}
                className="inline-flex h-8 items-center rounded-full border border-border px-3 text-sm text-fg-muted transition-colors hover:border-border-strong hover:text-fg aria-pressed:border-fg aria-pressed:bg-fg aria-pressed:text-bg"
              >
                {c}
              </button>
            ))}
          </div>
        </Field>
        {projectOptions.length ? (
          <Field label="Linked project" htmlFor="cb-project" optional error={errorFor("projectId")}>
            <Select id="cb-project" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">None</option>
              {projectOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
      </section>

      <div className="sticky bottom-20 z-10 -mx-4 border-t border-border bg-bg/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 lg:bottom-0">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? "Posting…" : editing ? "Save changes" : "Post it"}
        </Button>
      </div>
    </form>
  );
}
