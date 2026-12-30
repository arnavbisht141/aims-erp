"use client";
import { ArrowLeft, Check } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ChipInput } from "@/components/ui/chip-input";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { SwitchRow } from "@/components/ui/switch";
import { draftFrom, LinksEditor, type ProfileDraft } from "@/features/people/profile-form";
import { completeOnboarding } from "@/server/actions/people";
import { useAction } from "@/lib/use-action";
import type { EditableProfile } from "@/server/data/people";
import { firstName } from "@/lib/format";
import { cn } from "@/lib/utils";

const STEPS = ["Is this you?", "What are you into?", "Where can people find you?"] as const;

/** Three quick steps, built to finish in under 2 minutes on a phone (docs/04 §5). */
export function Onboarding({
  profile,
  skillSuggestions,
  interestSuggestions,
}: {
  profile: EditableProfile;
  skillSuggestions: string[];
  interestSuggestions: string[];
}) {
  const [step, setStep] = useState(0);
  const [done, setDone] = useState(false);
  const [d, setD] = useState<ProfileDraft>(() => ({
    ...draftFrom(profile),
    links: profile.links.length
      ? draftFrom(profile).links
      : [
          { platform: "github", url: "" },
          { platform: "linkedin", url: "" },
        ],
  }));
  const set = <K extends keyof ProfileDraft>(k: K, v: ProfileDraft[K]) => setD((x) => ({ ...x, [k]: v }));
  const { run, pending, errorFor } = useAction(completeOnboarding);
  const router = useRouter();
  const reduce = useReducedMotion();

  const canNext = step === 0 ? d.name.trim().length > 0 : step === 1 ? d.skills.length > 0 : true;

  function finish() {
    void run(
      { ...d, links: d.links.filter((l) => l.url.trim()), rollNo: d.rollNo || undefined },
      {
        onSuccess: () => setDone(true),
      },
    ).then((res) => {
      if (!res.ok && res.error.fieldErrors) {
        if (res.error.fieldErrors.name) setStep(0);
        else if (res.error.fieldErrors.skills) setStep(1);
      }
    });
  }

  if (done) {
    return (
      <motion.div
        initial={reduce ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: "easeOut" }}
        className="flex flex-col items-center text-center"
      >
        <motion.div
          initial={reduce ? false : { scale: 0.6, rotate: -8 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 260, damping: 16, delay: 0.1 }}
          className="mb-6 flex size-24 items-center justify-center rounded-3xl bg-accent text-accent-fg shadow-float"
        >
          <Check className="size-12" strokeWidth={3} />
        </motion.div>
        <h1 className="font-display text-3xl font-bold tracking-tight">
          You&apos;re in, {firstName(d.name)}.
        </h1>
        <p className="mt-3 text-fg-muted">
          First badge unlocked: First Steps. Your profile is live for the society.
        </p>
        <Button size="lg" className="mt-8 w-full" onClick={() => router.replace("/")}>
          Take me in
        </Button>
      </motion.div>
    );
  }

  return (
    <div className="flex flex-col">
      <div className="mb-8 flex items-center gap-2" aria-label={`Step ${step + 1} of 3`}>
        {STEPS.map((_, i) => (
          <span
            key={i}
            className={cn(
              "h-1.5 flex-1 rounded-full bg-surface-sunken transition-colors",
              i <= step && "bg-accent",
            )}
          />
        ))}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={step}
          initial={reduce ? false : { opacity: 0, x: 16 }}
          animate={{ opacity: 1, x: 0 }}
          exit={reduce ? undefined : { opacity: 0, x: -16 }}
          transition={{ duration: 0.16, ease: "easeOut" }}
          className="flex flex-col gap-6"
        >
          <div>
            <p className="text-sm font-medium text-accent-ink">Step {step + 1} of 3</p>
            <h1 className="mt-1 font-display text-3xl font-bold tracking-tight">
              {step === 0 ? "Hey. Is this you?" : STEPS[step]}
            </h1>
          </div>

          {step === 0 ? (
            <>
              <div className="flex items-center gap-4">
                <Avatar name={d.name || "?"} src={profile.avatarUrl} size="lg" />
                <p className="text-sm text-fg-muted">
                  This is how you&apos;ll show up in the directory and on projects.
                </p>
              </div>
              <Field label="Your name" htmlFor="ob-name" error={errorFor("name")}>
                <Input
                  id="ob-name"
                  value={d.name}
                  onChange={(e) => set("name", e.target.value)}
                  autoComplete="name"
                />
              </Field>
              <Field label="Pronouns" htmlFor="ob-pronouns" optional>
                <Input
                  id="ob-pronouns"
                  value={d.pronouns}
                  onChange={(e) => set("pronouns", e.target.value)}
                  placeholder="he/him, she/her, they/them…"
                />
              </Field>
              <Field
                label="One line about you"
                htmlFor="ob-bio"
                optional
                hint="Something like “building a RAG side-project, ask me about LangChain”."
              >
                <Textarea
                  id="ob-bio"
                  value={d.bio}
                  maxLength={400}
                  onChange={(e) => set("bio", e.target.value)}
                  className="min-h-20"
                />
              </Field>
            </>
          ) : null}

          {step === 1 ? (
            <>
              <Field
                label="Skills"
                htmlFor="ob-skills"
                error={errorFor("skills")}
                hint="Pick a few. You need at least one."
              >
                <ChipInput
                  id="ob-skills"
                  value={d.skills}
                  onChange={(v) => set("skills", v)}
                  suggestions={skillSuggestions}
                />
              </Field>
              <Field label="Interests" htmlFor="ob-interests" optional>
                <ChipInput
                  id="ob-interests"
                  value={d.interests}
                  onChange={(v) => set("interests", v)}
                  suggestions={interestSuggestions}
                />
              </Field>
              <div className="rounded-xl border border-border bg-surface px-4">
                <SwitchRow
                  id="ob-collab"
                  label="Open to collaborate"
                  description="People looking for teammates will see you."
                  checked={d.openToCollab}
                  onCheckedChange={(v) => set("openToCollab", v)}
                />
              </div>
            </>
          ) : null}

          {step === 2 ? (
            <>
              <Field
                label="Handles"
                error={errorFor("links")}
                hint="All optional. GitHub and LinkedIn are the ones people look for."
              >
                <LinksEditor links={d.links} onChange={(v) => set("links", v)} />
              </Field>
              <Field label="Phone / WhatsApp" htmlFor="ob-phone" optional error={errorFor("phone")}>
                <Input
                  id="ob-phone"
                  type="tel"
                  autoComplete="tel"
                  value={d.phone}
                  onChange={(e) => set("phone", e.target.value)}
                  placeholder="+91 98765 43210"
                />
              </Field>
              <div className="rounded-xl border border-border bg-surface px-4">
                <SwitchRow
                  id="ob-phone-visible"
                  label="Show my phone to members"
                  description="Off unless you turn it on."
                  checked={d.phoneVisible}
                  disabled={!d.phone}
                  onCheckedChange={(v) => set("phoneVisible", v)}
                />
              </div>
            </>
          ) : null}
        </motion.div>
      </AnimatePresence>

      <div className="mt-10 flex gap-3">
        {step > 0 ? (
          <Button variant="secondary" size="lg" onClick={() => setStep(step - 1)} aria-label="Back">
            <ArrowLeft />
          </Button>
        ) : null}
        {step < 2 ? (
          <Button size="lg" className="flex-1" disabled={!canNext} onClick={() => setStep(step + 1)}>
            Next
          </Button>
        ) : (
          <Button size="lg" className="flex-1" disabled={pending} onClick={finish}>
            {pending ? "Saving…" : "Finish"}
          </Button>
        )}
      </div>
    </div>
  );
}
