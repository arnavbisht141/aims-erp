"use client";
import { Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState } from "react";
import type { PersonRef } from "@/components/shared/person-chip";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { MemberPicker } from "@/features/events/member-picker";
import { ConfirmButton } from "@/features/tasks/confirm-button";
import { toIstLocalInput } from "@/lib/dates";
import { useAction } from "@/lib/use-action";
import { createContentItem, deleteContentItem, updateContentItem } from "@/server/actions/content";
import type { ContentEditData } from "@/server/data/content";
import { useContentMove } from "./board";
import {
  CONTENT_PLATFORM_LABELS,
  CONTENT_PLATFORMS,
  CONTENT_STATUS_LABELS,
  CONTENT_STATUSES,
  type ContentPlatform,
  type ContentStatus,
} from "./schema";
import { StatusMenu } from "./status-menu";

type Option = { id: string; label: string };
type Draft = {
  title: string;
  platform: ContentPlatform | "";
  plannedFor: string;
  status: ContentStatus;
  ownerId: string;
  collaboratorIds: string[];
  brief: string;
  assetUrl: string;
  postUrl: string;
  eventId: string;
  projectId: string;
};

/** Add or edit a content item. The owner defaults to you; collaborators are optional. */
export function ContentForm({
  item,
  people,
  events,
  projects,
  viewerId,
  defaults,
}: {
  item?: ContentEditData;
  people: PersonRef[];
  events: Option[];
  projects: Option[];
  viewerId: string;
  /** Prefill for new items, e.g. a date picked on the calendar or an event. */
  defaults?: { plannedFor?: string; eventId?: string };
}) {
  const [d, setD] = useState<Draft>(() => ({
    title: item?.title ?? "",
    platform: item?.platform ?? "",
    plannedFor: item?.plannedFor ? toIstLocalInput(item.plannedFor) : (defaults?.plannedFor ?? ""),
    status: item?.status ?? "idea",
    ownerId: item?.ownerId ?? viewerId,
    collaboratorIds: item?.collaboratorIds ?? [],
    brief: item?.brief ?? "",
    assetUrl: item?.assetUrl ?? "",
    postUrl: item?.postUrl ?? "",
    eventId: item?.eventId ?? defaults?.eventId ?? "",
    projectId: item?.projectId ?? "",
  }));
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const create = useAction(createContentItem);
  const update = useAction(updateContentItem);
  const { pending, errorFor } = item ? update : create;

  // Keep linked things that aren't in the pickers any more (a finished event) selectable.
  const eventOptions =
    item?.eventId && !events.some((e) => e.id === item.eventId)
      ? [...events, { id: item.eventId, label: item.eventLabel ?? "Linked event" }]
      : events;
  const projectOptions =
    item?.projectId && !projects.some((p) => p.id === item.projectId)
      ? [...projects, { id: item.projectId, label: item.projectLabel ?? "Linked project" }]
      : projects;

  function submit() {
    const input = {
      title: d.title,
      platform: d.platform as ContentPlatform,
      plannedFor: d.plannedFor || undefined,
      status: d.status,
      ownerId: d.ownerId || null,
      collaboratorIds: d.collaboratorIds.filter((id) => id !== d.ownerId),
      brief: d.brief,
      assetUrl: d.assetUrl || undefined,
      postUrl: d.postUrl || undefined,
      eventId: d.eventId || null,
      projectId: d.projectId || null,
    };
    if (item) {
      void update.run(
        { itemId: item.id, ...input },
        { success: "Saved.", redirectTo: `/content/${item.id}` },
      );
    } else {
      void create.run(input, { success: "Added to the calendar.", redirectTo: (r) => `/content/${r.id}` });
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
      <Field label="Working title" htmlFor="content-title" error={errorFor("title")}>
        <Input
          id="content-title"
          value={d.title}
          maxLength={140}
          onChange={(e) => set("title", e.target.value)}
          placeholder="Day in the life: AIMS hack night"
          autoFocus={!item}
        />
      </Field>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <Field label="Platform" htmlFor="content-platform" error={errorFor("platform")}>
          <Select
            id="content-platform"
            value={d.platform}
            onChange={(e) => set("platform", e.target.value as ContentPlatform | "")}
          >
            <option value="" disabled>
              Pick one
            </option>
            {CONTENT_PLATFORMS.map((p) => (
              <option key={p} value={p}>
                {CONTENT_PLATFORM_LABELS[p]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Status" htmlFor="content-status" error={errorFor("status")}>
          <Select
            id="content-status"
            value={d.status}
            onChange={(e) => set("status", e.target.value as ContentStatus)}
          >
            {CONTENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {CONTENT_STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <Field
        label="Goes live"
        htmlFor="content-planned"
        optional
        error={errorFor("plannedFor")}
        hint="Leave empty while it's still an idea. Times are IST."
      >
        <Input
          id="content-planned"
          type="datetime-local"
          value={d.plannedFor}
          onChange={(e) => set("plannedFor", e.target.value)}
        />
      </Field>

      <Field label="Owner" htmlFor="content-owner" error={errorFor("ownerId")}>
        <Select id="content-owner" value={d.ownerId} onChange={(e) => set("ownerId", e.target.value)}>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.id === viewerId ? `${p.name} (you)` : p.name}
            </option>
          ))}
        </Select>
      </Field>

      <Field label="Collaborators" optional error={errorFor("collaboratorIds")}>
        <MemberPicker
          label="Collaborators"
          options={people.filter((p) => p.id !== d.ownerId)}
          value={d.collaboratorIds.filter((id) => id !== d.ownerId)}
          onChange={(ids) => set("collaboratorIds", ids)}
          max={10}
          addLabel="Add collaborators"
        />
      </Field>

      <Field
        label="Brief or script"
        htmlFor="content-brief"
        optional
        error={errorFor("brief")}
        hint="Write it here, or paste a Drive link."
      >
        <Textarea
          id="content-brief"
          value={d.brief}
          maxLength={5000}
          onChange={(e) => set("brief", e.target.value)}
          className="min-h-32"
        />
      </Field>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <Field label="Raw footage or assets" htmlFor="content-asset" optional error={errorFor("assetUrl")}>
          <Input
            id="content-asset"
            inputMode="url"
            value={d.assetUrl}
            onChange={(e) => set("assetUrl", e.target.value)}
            placeholder="https://drive.google.com/…"
          />
        </Field>
        <Field label="Final post" htmlFor="content-post" optional error={errorFor("postUrl")}>
          <Input
            id="content-post"
            inputMode="url"
            value={d.postUrl}
            onChange={(e) => set("postUrl", e.target.value)}
            placeholder="https://instagram.com/…"
          />
        </Field>
      </div>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <Field label="For an event" htmlFor="content-event" optional error={errorFor("eventId")}>
          <Select id="content-event" value={d.eventId} onChange={(e) => set("eventId", e.target.value)}>
            <option value="">None</option>
            {eventOptions.map((e) => (
              <option key={e.id} value={e.id}>
                {e.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="For a project" htmlFor="content-project" optional error={errorFor("projectId")}>
          <Select id="content-project" value={d.projectId} onChange={(e) => set("projectId", e.target.value)}>
            <option value="">None</option>
            {projectOptions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="sticky bottom-20 z-10 -mx-4 border-t border-border bg-bg/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 lg:bottom-0">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? "Saving…" : item ? "Save changes" : "Add to calendar"}
        </Button>
      </div>
    </form>
  );
}

/** Status menu, edit and delete on an item's page (owner or reel managers). */
export function ContentActions({ id, title, status }: { id: string; title: string; status: ContentStatus }) {
  const router = useRouter();
  const [current, apply] = useOptimistic(status, (_s, m: { id: string; status: ContentStatus }) => m.status);
  const { move, pending: moving } = useContentMove();
  const { run, pending } = useAction(deleteContentItem);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <span className="inline-flex items-center gap-2 text-sm text-fg-subtle">
        Status
        <StatusMenu
          status={current}
          label={title}
          disabled={moving}
          onChange={(next) => move(id, next, apply)}
        />
      </span>
      <Button asChild variant="secondary">
        <Link href={`/content/${id}/edit`}>
          <Pencil /> Edit
        </Link>
      </Button>
      <ConfirmButton
        title="Delete this content item?"
        body="It comes off the calendar for everyone. This can't be undone."
        pending={pending}
        onConfirm={async () => {
          const res = await run({ itemId: id }, { success: "Deleted." });
          if (res.ok) router.replace("/content");
          return res.ok;
        }}
      >
        <Trash2 /> Delete
      </ConfirmButton>
    </div>
  );
}
