"use client";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ChipInput } from "@/components/ui/chip-input";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { SwitchRow } from "@/components/ui/switch";
import { LINK_LABELS, LINK_PLATFORMS, type LinkPlatform } from "@/lib/schemas/profile";
import { updateProfile } from "@/server/actions/people";
import { useAction } from "@/lib/use-action";
import type { EditableProfile } from "@/server/data/people";

export type ProfileDraft = {
  name: string;
  pronouns: string;
  bio: string;
  skills: string[];
  interests: string[];
  links: { platform: LinkPlatform; url: string }[];
  phone: string;
  phoneVisible: boolean;
  openToCollab: boolean;
  rollNo: string;
};

export function draftFrom(p: EditableProfile): ProfileDraft {
  return {
    name: p.name,
    pronouns: p.pronouns ?? "",
    bio: p.bio ?? "",
    skills: p.skills,
    interests: p.interests,
    links: p.links.map((l) => ({ platform: l.platform as LinkPlatform, url: l.url })),
    phone: p.phone ?? "",
    phoneVisible: p.phoneVisible,
    openToCollab: p.openToCollab,
    rollNo: p.rollNo ?? "",
  };
}

export function LinksEditor({
  links,
  onChange,
}: {
  links: ProfileDraft["links"];
  onChange: (l: ProfileDraft["links"]) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      {links.map((l, i) => (
        <div key={i} className="flex gap-2">
          <Select
            aria-label="Platform"
            className="w-36 shrink-0"
            value={l.platform}
            onChange={(e) =>
              onChange(
                links.map((x, j) => (j === i ? { ...x, platform: e.target.value as LinkPlatform } : x)),
              )
            }
          >
            {LINK_PLATFORMS.map((p) => (
              <option key={p} value={p}>
                {LINK_LABELS[p]}
              </option>
            ))}
          </Select>
          <Input
            aria-label={`${LINK_LABELS[l.platform]} link`}
            inputMode="url"
            placeholder="https://"
            value={l.url}
            onChange={(e) => onChange(links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))}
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
      {links.length < 10 ? (
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          onClick={() => {
            const used = new Set(links.map((l) => l.platform));
            onChange([...links, { platform: LINK_PLATFORMS.find((p) => !used.has(p)) ?? "other", url: "" }]);
          }}
        >
          <Plus /> Add a link
        </Button>
      ) : null}
    </div>
  );
}

/** Full profile editor used on /settings (and by tech admins for someone else). */
export function ProfileForm({
  profile,
  skillSuggestions,
  interestSuggestions,
  allowRollNo,
}: {
  profile: EditableProfile;
  skillSuggestions: string[];
  interestSuggestions: string[];
  allowRollNo: boolean;
}) {
  const [d, setD] = useState(() => draftFrom(profile));
  const { run, pending, errorFor } = useAction(updateProfile);
  const set = <K extends keyof ProfileDraft>(k: K, v: ProfileDraft[K]) => setD((x) => ({ ...x, [k]: v }));

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          { ...d, memberId: profile.id, rollNo: d.rollNo || undefined },
          { success: "Profile saved." },
        );
      }}
    >
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <Field label="Name" htmlFor="pf-name" error={errorFor("name")}>
          <Input
            id="pf-name"
            value={d.name}
            onChange={(e) => set("name", e.target.value)}
            autoComplete="name"
          />
        </Field>
        <Field label="Pronouns" htmlFor="pf-pronouns" optional error={errorFor("pronouns")}>
          <Input
            id="pf-pronouns"
            value={d.pronouns}
            onChange={(e) => set("pronouns", e.target.value)}
            placeholder="she/her"
          />
        </Field>
      </div>
      <Field
        label="Bio"
        htmlFor="pf-bio"
        optional
        error={errorFor("bio")}
        hint={d.bio ? `${d.bio.length}/400` : "Add a short bio so others know what you work on."}
      >
        <Textarea id="pf-bio" value={d.bio} maxLength={400} onChange={(e) => set("bio", e.target.value)} />
      </Field>
      <Field
        label="Skills"
        htmlFor="pf-skills"
        error={errorFor("skills")}
        hint="What could you help someone with?"
      >
        <ChipInput
          id="pf-skills"
          value={d.skills}
          onChange={(v) => set("skills", v)}
          suggestions={skillSuggestions}
          invalid={!!errorFor("skills")}
        />
      </Field>
      <Field label="Interests" htmlFor="pf-interests" optional>
        <ChipInput
          id="pf-interests"
          value={d.interests}
          onChange={(v) => set("interests", v)}
          suggestions={interestSuggestions}
        />
      </Field>
      <Field label="Links" error={errorFor("links")}>
        <LinksEditor links={d.links} onChange={(v) => set("links", v)} />
      </Field>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <Field label="Phone / WhatsApp" htmlFor="pf-phone" optional error={errorFor("phone")}>
          <Input
            id="pf-phone"
            type="tel"
            autoComplete="tel"
            value={d.phone}
            onChange={(e) => set("phone", e.target.value)}
            placeholder="+91 98765 43210"
          />
        </Field>
        <Field
          label="Roll number"
          htmlFor="pf-roll"
          optional
          error={errorFor("rollNo")}
          hint={allowRollNo ? undefined : "Comes from the roster. You can fill it in only if it's empty."}
        >
          <Input
            id="pf-roll"
            value={d.rollNo}
            disabled={!allowRollNo && !!profile.rollNo}
            onChange={(e) => set("rollNo", e.target.value)}
            placeholder="2K24/CO/123"
          />
        </Field>
      </div>
      <div className="divide-y divide-border rounded-xl border border-border bg-surface px-4">
        <SwitchRow
          id="pf-phone-visible"
          label="Show my phone to members"
          description="Off by default. Only AIMS members can ever see it."
          checked={d.phoneVisible}
          disabled={!d.phone}
          onCheckedChange={(v) => set("phoneVisible", v)}
        />
        <SwitchRow
          id="pf-collab"
          label="Open to collaborate"
          description="Puts you in “people who might fit” on the collab board."
          checked={d.openToCollab}
          onCheckedChange={(v) => set("openToCollab", v)}
        />
      </div>
      <div className="sticky bottom-20 z-10 -mx-4 border-t border-border bg-bg/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 lg:bottom-0">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? "Saving…" : "Save profile"}
        </Button>
      </div>
    </form>
  );
}
