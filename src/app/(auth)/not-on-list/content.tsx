"use client";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { requestAccess } from "@/server/actions/access";
import { useAction } from "@/lib/use-action";

const COPY: Record<string, { title: string; body: string }> = {
  not_on_list: {
    title: "You're not on the AIMS list yet.",
    body: "Signed in with the wrong Google account? Try another one. New here? Ask for access below and the tech admin will sort it.",
  },
  inactive: {
    title: "Your account is switched off.",
    body: "Your AIMS membership is marked inactive. If that's a mistake, ask for access again and mention it.",
  },
  email_unverified: {
    title: "Google didn't confirm that email.",
    body: "Use a Google account with a verified email address.",
  },
};

export function NotOnListContent({ code }: { code: string }) {
  const copy = COPY[code] ?? {
    title: "That sign-in didn't work.",
    body: "Something went wrong on the way back from Google. Try again.",
  };
  const { run, pending, errorFor } = useAction(requestAccess);
  const [done, setDone] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", gradYear: "", message: "" });

  if (done) {
    return (
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Request sent.</h1>
        <p className="mt-3 text-fg-muted">
          The tech admin will add you soon. Once they do, sign in with the same email.
        </p>
        <Button asChild variant="secondary" className="mt-6">
          <Link href="/sign-in">Back to sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      <h1 className="font-display text-2xl font-bold tracking-tight text-balance">{copy.title}</h1>
      <p className="mt-3 text-pretty text-fg-muted">{copy.body}</p>
      <Button asChild size="lg" className="mt-6 w-full">
        <Link href="/sign-in">Try a different Google account</Link>
      </Button>

      <form
        className="mt-10 flex flex-col gap-4 border-t border-border pt-8"
        onSubmit={(e) => {
          e.preventDefault();
          void run(
            {
              name: form.name,
              email: form.email,
              gradYear: form.gradYear ? Number(form.gradYear) : undefined,
              message: form.message,
            },
            { onSuccess: () => setDone(true) },
          );
        }}
      >
        <h2 className="font-semibold">Request access</h2>
        <Field label="Your name" htmlFor="ra-name" error={errorFor("name")}>
          <Input
            id="ra-name"
            autoComplete="name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </Field>
        <Field label="Google email you'll sign in with" htmlFor="ra-email" error={errorFor("email")}>
          <Input
            id="ra-email"
            type="email"
            autoComplete="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
        </Field>
        <Field
          label="Graduation year"
          htmlFor="ra-grad"
          optional
          error={errorFor("gradYear")}
          hint="The year your degree ends, e.g. 2029."
        >
          <Input
            id="ra-grad"
            inputMode="numeric"
            value={form.gradYear}
            onChange={(e) => setForm({ ...form, gradYear: e.target.value.replace(/\D/g, "").slice(0, 4) })}
          />
        </Field>
        <Field label="Anything we should know?" htmlFor="ra-msg" optional error={errorFor("message")}>
          <Textarea
            id="ra-msg"
            value={form.message}
            onChange={(e) => setForm({ ...form, message: e.target.value })}
          />
        </Field>
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Sending…" : "Send request"}
        </Button>
      </form>
    </div>
  );
}
