"use client";
import { Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { PersonRef } from "@/components/shared/person-chip";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { ConfirmButton } from "@/features/tasks/confirm-button";
import { useAction } from "@/lib/use-action";
import { createEvent, deleteEvent, updateEvent } from "@/server/actions/events";
import type { EventEditData } from "@/server/data/events";
import { MemberPicker } from "./member-picker";
import { EVENT_STATUS_LABELS, EVENT_STATUSES, type EventStatus } from "./schema";

type Draft = {
  name: string;
  startsOn: string;
  endsOn: string;
  venue: string;
  status: EventStatus;
  descriptionMd: string;
  organizerIds: string[];
};

/** Create or edit an event. On create, the creator is an organizer automatically. */
export function EventForm({
  event,
  people,
  viewerId,
}: {
  event?: EventEditData;
  people: PersonRef[];
  viewerId: string;
}) {
  const [d, setD] = useState<Draft>(() => ({
    name: event?.name ?? "",
    startsOn: event?.startsOn ?? "",
    endsOn: event?.endsOn ?? "",
    venue: event?.venue ?? "",
    status: event?.status ?? "planning",
    descriptionMd: event?.descriptionMd ?? "",
    organizerIds: event ? event.organizerIds : [],
  }));
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const create = useAction(createEvent);
  const update = useAction(updateEvent);
  const { pending, errorFor } = event ? update : create;

  function submit() {
    const input = { ...d, venue: d.venue || undefined };
    if (event) {
      void update.run(
        { eventId: event.id, ...input },
        { success: "Event updated.", redirectTo: `/events/${event.id}` },
      );
    } else {
      void create.run(input, {
        success: "Event created. Add volunteer slots once you know what you need.",
        redirectTo: (r) => `/events/${r.id}`,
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
      <Field label="Name" htmlFor="event-name" error={errorFor("name")}>
        <Input
          id="event-name"
          value={d.name}
          maxLength={120}
          onChange={(e) => set("name", e.target.value)}
          placeholder="Hack the Mind 2027"
          autoFocus={!event}
        />
      </Field>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <Field label="Starts" htmlFor="event-start" error={errorFor("startsOn")}>
          <Input
            id="event-start"
            type="date"
            value={d.startsOn}
            onChange={(e) => {
              const v = e.target.value;
              setD((x) => ({ ...x, startsOn: v, endsOn: !x.endsOn || x.endsOn < v ? v : x.endsOn }));
            }}
          />
        </Field>
        <Field label="Ends" htmlFor="event-end" error={errorFor("endsOn")}>
          <Input
            id="event-end"
            type="date"
            value={d.endsOn}
            min={d.startsOn || undefined}
            onChange={(e) => set("endsOn", e.target.value)}
          />
        </Field>
      </div>

      <Field label="Venue" htmlFor="event-venue" optional error={errorFor("venue")}>
        <Input
          id="event-venue"
          value={d.venue}
          maxLength={200}
          onChange={(e) => set("venue", e.target.value)}
          placeholder="SPS-13, DTU"
        />
      </Field>

      <Field label="Status" error={errorFor("status")}>
        <Segmented<EventStatus>
          label="Status"
          value={d.status}
          className="w-full sm:w-auto"
          options={EVENT_STATUSES.map((s) => ({ value: s, label: EVENT_STATUS_LABELS[s] }))}
          onValueChange={(v) => set("status", v)}
        />
      </Field>

      <Field
        label="What's it about"
        htmlFor="event-description"
        optional
        error={errorFor("descriptionMd")}
        hint="Supports **bold**, `code`, “- ” lists and links."
      >
        <Textarea
          id="event-description"
          value={d.descriptionMd}
          maxLength={5000}
          onChange={(e) => set("descriptionMd", e.target.value)}
          className="min-h-32"
        />
      </Field>

      <Field
        label="Organizers"
        error={errorFor("organizerIds")}
        hint={
          event
            ? "Organizers can edit the event and see who volunteered."
            : "You're an organizer automatically."
        }
      >
        <MemberPicker
          label="Organizers"
          options={people}
          value={d.organizerIds}
          onChange={(ids) => set("organizerIds", ids)}
          max={20}
          addLabel="Add organizers"
          locked={event ? [] : [viewerId]}
        />
      </Field>

      <div className="sticky bottom-20 z-10 -mx-4 border-t border-border bg-bg/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 lg:bottom-0">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? "Saving…" : event ? "Save changes" : "Create event"}
        </Button>
      </div>
    </form>
  );
}

export function EventActions({ id, canDelete }: { id: string; canDelete: boolean }) {
  const router = useRouter();
  const { run, pending } = useAction(deleteEvent);
  return (
    <div className="flex flex-wrap gap-2">
      <Button asChild variant="secondary">
        <Link href={`/events/${id}/edit`}>
          <Pencil /> Edit
        </Link>
      </Button>
      {canDelete ? (
        <ConfirmButton
          title="Delete this event?"
          body="Volunteer slots and sign-ups go with it. Linked tasks stay, minus the link."
          pending={pending}
          onConfirm={async () => {
            const res = await run({ eventId: id }, { success: "Event deleted." });
            if (res.ok) router.replace("/events");
            return res.ok;
          }}
        >
          <Trash2 /> Delete
        </ConfirmButton>
      ) : null}
    </div>
  );
}
