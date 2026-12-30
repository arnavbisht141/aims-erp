"use client";
import { Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { SwitchRow } from "@/components/ui/switch";
import type { SimpleAudience } from "@/features/polls/audience";
import { AudiencePicker } from "@/features/polls/audience-picker";
import { ConfirmButton } from "@/features/tasks/confirm-button";
import { useAction } from "@/lib/use-action";
import { deleteAnnouncement, postAnnouncement, updateAnnouncement } from "@/server/actions/announcements";
import type { AnnouncementEditData } from "@/server/data/announcements";
import type { AnnouncementKind } from "./schema";

type Draft = {
  kind: AnnouncementKind;
  title: string;
  bodyMd: string;
  audience: SimpleAudience;
  pinned: boolean;
  important: boolean;
  ctaLabel: string;
  ctaUrl: string;
  coverUrl: string;
};

/** Post or edit an announcement. "Important" also emails the audience straight away. */
export function AnnouncementForm({ announcement }: { announcement?: AnnouncementEditData }) {
  const [d, setD] = useState<Draft>(() => ({
    kind: announcement?.kind ?? "normal",
    title: announcement?.title ?? "",
    bodyMd: announcement?.bodyMd ?? "",
    audience: announcement?.audience ?? { kind: "all" },
    pinned: announcement?.pinned ?? false,
    important: announcement?.important ?? false,
    ctaLabel: announcement?.ctaLabel ?? "",
    ctaUrl: announcement?.ctaUrl ?? "",
    coverUrl: announcement?.coverUrl ?? "",
  }));
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const post = useAction(postAnnouncement);
  const update = useAction(updateAnnouncement);
  const { pending, errorFor } = announcement ? update : post;

  function submit() {
    const input = {
      ...d,
      ctaLabel: d.ctaLabel || undefined,
      ctaUrl: d.ctaUrl || undefined,
      coverUrl: d.coverUrl || undefined,
    };
    if (announcement) {
      void update.run(
        { announcementId: announcement.id, ...input },
        { success: "Announcement updated.", redirectTo: `/announcements/${announcement.id}` },
      );
    } else {
      void post.run(input, {
        success: d.important ? "Posted. Everyone it's for is getting an email." : "Posted.",
        redirectTo: (r) => `/announcements/${r.id}`,
      });
    }
  }

  return (
    <form
      className="flex max-w-2xl flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Segmented<AnnouncementKind>
        label="Kind"
        value={d.kind}
        className="w-full sm:w-auto"
        options={[
          { value: "normal", label: "Announcement" },
          { value: "win", label: "Win" },
        ]}
        onValueChange={(v) => set("kind", v)}
      />
      {d.kind === "win" ? (
        <p className="-mt-3 text-sm text-fg-subtle">
          Wins celebrate someone. Post them only with that person&apos;s okay.
        </p>
      ) : null}

      <Field label="Title" htmlFor="ann-title" error={errorFor("title")}>
        <Input
          id="ann-title"
          value={d.title}
          maxLength={140}
          onChange={(e) => set("title", e.target.value)}
          placeholder={
            d.kind === "win" ? "Aman's team won the Smart India Hackathon" : "GBM moved to Friday, 5pm"
          }
          autoFocus={!announcement}
        />
      </Field>

      <Field
        label="Body"
        htmlFor="ann-body"
        optional
        error={errorFor("bodyMd")}
        hint="Supports **bold**, `code`, “- ” lists and links."
      >
        <Textarea
          id="ann-body"
          value={d.bodyMd}
          maxLength={5000}
          onChange={(e) => set("bodyMd", e.target.value)}
          className="min-h-40"
        />
      </Field>

      <Field label="Who sees it" error={errorFor("audience")}>
        <AudiencePicker value={d.audience} onChange={(a) => set("audience", a)} />
      </Field>

      <div className="divide-y divide-border rounded-xl border border-border bg-surface px-4">
        <SwitchRow
          id="ann-pinned"
          label="Pin to the top"
          description="Stays above newer posts until you unpin it."
          checked={d.pinned}
          onCheckedChange={(v) => set("pinned", v)}
        />
        <SwitchRow
          id="ann-important"
          label="Important"
          description={
            announcement?.important
              ? "Already emailed when it was marked important."
              : "Also emails everyone it's for, right away. Use sparingly."
          }
          checked={d.important}
          onCheckedChange={(v) => set("important", v)}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-[200px_minmax(0,1fr)]">
        <Field label="Button label" htmlFor="ann-cta-label" optional error={errorFor("ctaLabel")}>
          <Input
            id="ann-cta-label"
            value={d.ctaLabel}
            maxLength={40}
            onChange={(e) => set("ctaLabel", e.target.value)}
            placeholder="Register"
          />
        </Field>
        <Field label="Button link" htmlFor="ann-cta-url" optional error={errorFor("ctaUrl")}>
          <Input
            id="ann-cta-url"
            inputMode="url"
            value={d.ctaUrl}
            onChange={(e) => set("ctaUrl", e.target.value)}
            placeholder="https://"
          />
        </Field>
      </div>

      <Field
        label="Cover image link"
        htmlFor="ann-cover"
        optional
        error={errorFor("coverUrl")}
        hint="A direct image link. Wide images (2:1) look best."
      >
        <Input
          id="ann-cover"
          inputMode="url"
          value={d.coverUrl}
          onChange={(e) => set("coverUrl", e.target.value)}
          placeholder="https://"
        />
      </Field>

      <div className="sticky bottom-20 z-10 -mx-4 border-t border-border bg-bg/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 lg:bottom-0">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? "Saving…" : announcement ? "Save changes" : "Post it"}
        </Button>
      </div>
    </form>
  );
}

export function AnnouncementActions({ id }: { id: string }) {
  const router = useRouter();
  const { run, pending } = useAction(deleteAnnouncement);
  return (
    <div className="flex flex-wrap gap-2">
      <Button asChild variant="secondary">
        <Link href={`/announcements/${id}/edit`}>
          <Pencil /> Edit
        </Link>
      </Button>
      <ConfirmButton
        title="Delete this announcement?"
        body="Reactions and comments go with it. This can't be undone."
        pending={pending}
        onConfirm={async () => {
          const res = await run({ announcementId: id }, { success: "Announcement deleted." });
          if (res.ok) router.replace("/announcements");
          return res.ok;
        }}
      >
        <Trash2 /> Delete
      </ConfirmButton>
    </div>
  );
}
