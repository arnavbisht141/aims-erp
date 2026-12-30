"use client";
import { FlaskConical, Lightbulb, Target } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ChipInput } from "@/components/ui/chip-input";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { useAction } from "@/lib/use-action";
import { createAssignedProject, proposeProject, updateProject } from "@/server/actions/projects";
import {
  ProjectLinksEditor,
  RadioCards,
  RolesEditor,
  TeamEditor,
  type LinkDraft,
  type MemberOption,
  type RoleDraft,
  type TeamDraft,
} from "./form-parts";
import { PROJECT_KIND_HINTS, PROJECT_KIND_LABELS, type ProjectKind } from "./logic";

const KIND_ICONS = { independent: Lightbulb, assigned: Target, research: FlaskConical } as const;

export type ProjectFormInitial = {
  title?: string;
  tagline?: string;
  descriptionMd?: string;
  kind?: ProjectKind;
  tags?: string[];
  links?: LinkDraft[];
  roles?: RoleDraft[];
};

type Mode =
  | { kind: "propose"; fromCollabId?: string }
  | { kind: "assigned"; memberOptions: MemberOption[] }
  | { kind: "edit"; projectId: string; slug: string };

/**
 * One form for proposing (anyone), creating an assigned project (council) and editing. Only title,
 * tagline and kind are required, so a 1st year can pitch from a phone in under two minutes.
 */
export function ProjectForm({
  mode,
  initial = {},
  kindOptions,
  tagSuggestions,
  skillSuggestions,
}: {
  mode: Mode;
  initial?: ProjectFormInitial;
  kindOptions: ProjectKind[];
  tagSuggestions: string[];
  skillSuggestions: string[];
}) {
  const [title, setTitle] = useState(initial.title ?? "");
  const [tagline, setTagline] = useState(initial.tagline ?? "");
  const [descriptionMd, setDescription] = useState(initial.descriptionMd ?? "");
  const [kind, setKind] = useState<ProjectKind>(initial.kind ?? kindOptions[0] ?? "independent");
  const [tags, setTags] = useState<string[]>(initial.tags ?? []);
  const [links, setLinks] = useState<LinkDraft[]>(initial.links ?? []);
  const [roles, setRoles] = useState<RoleDraft[]>(initial.roles ?? []);
  const [team, setTeam] = useState<TeamDraft[]>([]);

  const propose = useAction(proposeProject);
  const assigned = useAction(createAssignedProject);
  const edit = useAction(updateProject);
  const pending = propose.pending || assigned.pending || edit.pending;
  const errorFor = (f: string) => propose.errorFor(f) ?? assigned.errorFor(f) ?? edit.errorFor(f);

  const base = {
    title,
    tagline,
    descriptionMd,
    tags,
    links: links
      .filter((l) => l.url.trim())
      .map((l) => ({ kind: l.kind, url: l.url.trim(), label: l.label.trim() || undefined })),
  };
  const cleanRoles = roles
    .filter((r) => r.title.trim() || r.skills.length)
    .map((r) => ({ title: r.title, skills: r.skills, slots: r.slots }));

  function submit() {
    if (mode.kind === "propose") {
      void propose.run(
        {
          ...base,
          kind: kind === "research" ? "research" : "independent",
          roles: cleanRoles,
          fromCollabId: mode.fromCollabId,
        },
        { success: "Proposal sent. The council will take a look.", redirectTo: (d) => `/projects/${d.slug}` },
      );
    } else if (mode.kind === "assigned") {
      void assigned.run(
        {
          ...base,
          kind,
          roles: cleanRoles,
          team: team
            .filter((t) => t.memberId)
            .map((t) => ({ memberId: t.memberId, role: t.role, roleTitle: t.roleTitle.trim() || undefined })),
        },
        { success: "Project created. The team's been told.", redirectTo: (d) => `/projects/${d.slug}` },
      );
    } else {
      void edit.run(
        { ...base, kind, projectId: mode.projectId },
        { success: "Saved.", redirectTo: (d) => `/projects/${d.slug}` },
      );
    }
  }

  const submitLabel =
    mode.kind === "propose" ? "Send proposal" : mode.kind === "assigned" ? "Create project" : "Save changes";

  return (
    <form
      className="flex flex-col gap-8"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <section className="flex flex-col gap-6">
        <Field label="Project name" htmlFor="pj-title" error={errorFor("title")}>
          <Input
            id="pj-title"
            value={title}
            maxLength={80}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Mess menu RAG bot"
          />
        </Field>
        <Field
          label="One line on what it does"
          htmlFor="pj-tagline"
          error={errorFor("tagline")}
          hint={tagline ? `${tagline.length}/140` : "This is what people see in lists, so make it count."}
        >
          <Input
            id="pj-tagline"
            value={tagline}
            maxLength={140}
            onChange={(e) => setTagline(e.target.value)}
            placeholder="Ask the mess menu anything, in Hinglish"
          />
        </Field>
        {kindOptions.length > 1 ? (
          <RadioCards
            name="pj-kind"
            legend="What kind of project?"
            value={kind}
            onChange={setKind}
            columns={kindOptions.length === 3 ? 3 : 2}
            options={kindOptions.map((k) => ({
              value: k,
              label: PROJECT_KIND_LABELS[k],
              hint: PROJECT_KIND_HINTS[k],
              icon: KIND_ICONS[k],
            }))}
          />
        ) : null}
      </section>

      <section className="flex flex-col gap-6">
        <Field
          label="The pitch"
          htmlFor="pj-desc"
          optional
          error={errorFor("descriptionMd")}
          hint="Why it's cool, what you'll build, what you need. Blank line for a new paragraph, “- ” for bullets."
        >
          <Textarea
            id="pj-desc"
            value={descriptionMd}
            maxLength={5000}
            onChange={(e) => setDescription(e.target.value)}
            className="min-h-32"
          />
        </Field>
        <Field
          label="Tags and tech"
          htmlFor="pj-tags"
          optional
          error={errorFor("tags")}
          hint="Used to match people to your open roles."
        >
          <ChipInput
            id="pj-tags"
            value={tags}
            onChange={setTags}
            suggestions={tagSuggestions}
            placeholder="PyTorch, Next.js…"
            max={10}
          />
        </Field>
        <Field label="Links" optional error={errorFor("links")}>
          <ProjectLinksEditor links={links} onChange={setLinks} />
        </Field>
      </section>

      {mode.kind !== "edit" ? (
        <section className="flex flex-col gap-3">
          <div>
            <h2 className="text-sm font-medium text-fg">Who do you need?</h2>
            <p className="mt-1 text-sm text-fg-subtle">
              Open roles show up on the board so people can ask to join. You can add more later.
            </p>
          </div>
          <RolesEditor roles={roles} onChange={setRoles} skillSuggestions={skillSuggestions} />
          {errorFor("roles") ? (
            <p role="alert" className="text-sm text-danger">
              {errorFor("roles")}
            </p>
          ) : null}
        </section>
      ) : null}

      {mode.kind === "assigned" ? (
        <section className="flex flex-col gap-3">
          <div>
            <h2 className="text-sm font-medium text-fg">Team</h2>
            <p className="mt-1 text-sm text-fg-subtle">
              One or two leads, plus anyone already on it. Everyone gets a heads-up.
            </p>
          </div>
          <TeamEditor team={team} onChange={setTeam} options={mode.memberOptions} />
          {errorFor("team") ? (
            <p role="alert" className="text-sm text-danger">
              {errorFor("team")}
            </p>
          ) : null}
        </section>
      ) : null}

      <div className="sticky bottom-20 z-10 -mx-4 border-t border-border bg-bg/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 lg:bottom-0">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? "Sending…" : submitLabel}
        </Button>
        {mode.kind === "propose" ? (
          <p className="mt-2 hidden text-sm text-fg-subtle sm:block">
            The council reviews proposals. You’ll get a notification either way.
          </p>
        ) : null}
      </div>
    </form>
  );
}
