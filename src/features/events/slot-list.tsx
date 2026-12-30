"use client";
import { Check, Clock, Plus, Trash2, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { PersonChip } from "@/components/shared/person-chip";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { ConfirmButton } from "@/features/tasks/confirm-button";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";
import { cancelSignup, createSlot, deleteSlot, signUpForSlot } from "@/server/actions/events";
import type { SlotView } from "@/server/data/events";
import { slotTimeRange } from "./status";

type Change = { slotId: string; join: boolean };

/**
 * Volunteer slots: sign up or cancel in one tap (optimistic; the server enforces capacity with a
 * row lock and says so if the last spot just went). Organizers also see who's on each slot.
 */
export function SlotList({
  eventId,
  slots,
  canManage,
  canVolunteer,
  defaultDate,
}: {
  eventId: string;
  slots: SlotView[];
  canManage: boolean;
  canVolunteer: boolean;
  /** The event's first day, to prefill new slots. */
  defaultDate: string;
}) {
  const router = useRouter();
  const [view, apply] = useOptimistic(slots, (state, c: Change) =>
    state.map((s) =>
      s.id === c.slotId ? { ...s, mine: c.join, taken: Math.max(0, s.taken + (c.join ? 1 : -1)) } : s,
    ),
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const remove = useAction(deleteSlot);

  function toggle(s: SlotView) {
    const join = !s.mine;
    setBusy(s.id);
    startTransition(async () => {
      apply({ slotId: s.id, join });
      const res = join ? await signUpForSlot({ slotId: s.id }) : await cancelSignup({ slotId: s.id });
      setBusy(null);
      if (!res.ok) {
        if (res.error.code === "unauthenticated") router.push("/sign-in");
        else toast.error(res.error.message);
        return;
      }
      toast.success(
        join ? `You're on “${s.title}”. Thank you!` : "You're off that slot. Thanks for saying so early.",
      );
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {view.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border-strong px-4 py-6 text-center text-sm text-fg-muted">
          {canManage
            ? "No volunteer slots yet. Add one when you know what help you need."
            : "No volunteer slots yet. Check back closer to the day."}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {view.map((s) => {
            const full = s.taken >= s.capacity;
            const pct = Math.min(100, Math.round((s.taken / s.capacity) * 100));
            return (
              <li
                key={s.id}
                className={cn("rounded-xl border bg-surface p-4", s.mine ? "border-accent" : "border-border")}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-fg">{s.title}</p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-sm text-fg-muted">
                      <Clock className="size-4 shrink-0" aria-hidden />
                      {slotTimeRange(s.startsAt, s.endsAt)}
                    </p>
                  </div>
                  {canVolunteer ? (
                    s.mine ? (
                      <Button
                        variant="secondary"
                        onClick={() => toggle(s)}
                        disabled={busy === s.id}
                        aria-label={`Cancel your spot on ${s.title}`}
                      >
                        <Check /> You&apos;re in · Cancel
                      </Button>
                    ) : (
                      <Button onClick={() => toggle(s)} disabled={full || busy === s.id}>
                        {full ? "Full" : "Sign up"}
                      </Button>
                    )
                  ) : null}
                </div>

                <div className="mt-3 flex items-center gap-3">
                  <div
                    className="h-2 flex-1 overflow-hidden rounded-full bg-surface-sunken"
                    role="meter"
                    aria-valuemin={0}
                    aria-valuemax={s.capacity}
                    aria-valuenow={s.taken}
                    aria-label={`${s.taken} of ${s.capacity} spots filled`}
                  >
                    <div
                      className={cn(
                        "h-full rounded-full transition-[width] duration-300",
                        full ? "bg-success" : "bg-accent",
                      )}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="tabular text-sm text-fg-muted">
                    {s.taken}/{s.capacity} {full ? "· full" : `· ${s.capacity - s.taken} open`}
                  </span>
                </div>

                {s.roster !== null ? (
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-3">
                    <span className="inline-flex items-center gap-1.5 text-sm text-fg-subtle">
                      <Users className="size-4" aria-hidden /> {s.roster.length ? "Signed up" : "Nobody yet"}
                    </span>
                    {s.roster.map((p) => (
                      <PersonChip key={p.id} person={p} subtle />
                    ))}
                    {canManage ? (
                      <ConfirmButton
                        title={`Remove “${s.title}”?`}
                        body={
                          s.taken
                            ? "Everyone signed up loses their spot. This can't be undone."
                            : "This can't be undone."
                        }
                        confirmLabel="Remove slot"
                        pending={remove.pending}
                        className="ml-auto"
                        onConfirm={async () =>
                          (await remove.run({ slotId: s.id }, { success: "Slot removed." })).ok
                        }
                      >
                        <Trash2 /> Remove
                      </ConfirmButton>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {canManage ? <AddSlot eventId={eventId} defaultDate={defaultDate} /> : null}
    </div>
  );
}

function AddSlot({ eventId, defaultDate }: { eventId: string; defaultDate: string }) {
  const [open, setOpen] = useState(false);
  const blank = () => ({
    title: "",
    startsAt: `${defaultDate}T10:00`,
    endsAt: `${defaultDate}T13:00`,
    capacity: "4",
  });
  const [d, setD] = useState(blank);
  const { run, pending, errorFor, setFieldErrors } = useAction(createSlot);

  async function submit() {
    const res = await run(
      { eventId, title: d.title, startsAt: d.startsAt, endsAt: d.endsAt, capacity: Number(d.capacity) || 0 },
      { success: "Slot added." },
    );
    if (res.ok) {
      setOpen(false);
      setD(blank());
    }
  }

  return (
    <>
      <Button variant="secondary" className="self-start" onClick={() => setOpen(true)}>
        <Plus /> Add a slot
      </Button>
      <Sheet
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setFieldErrors({});
        }}
        title="Add a volunteer slot"
        description="Like “Registration desk, 10 am – 1 pm, needs 4”. Times are IST."
        footer={
          <Button className="w-full sm:w-auto" disabled={pending} onClick={() => void submit()}>
            {pending ? "Adding…" : "Add slot"}
          </Button>
        }
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Field label="What's the job" htmlFor="slot-title" error={errorFor("title")}>
            <Input
              id="slot-title"
              value={d.title}
              maxLength={100}
              onChange={(e) => setD({ ...d, title: e.target.value })}
              placeholder="Registration desk"
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Starts" htmlFor="slot-start" error={errorFor("startsAt")}>
              <Input
                id="slot-start"
                type="datetime-local"
                value={d.startsAt}
                onChange={(e) => setD({ ...d, startsAt: e.target.value })}
              />
            </Field>
            <Field label="Ends" htmlFor="slot-end" error={errorFor("endsAt")}>
              <Input
                id="slot-end"
                type="datetime-local"
                value={d.endsAt}
                min={d.startsAt}
                onChange={(e) => setD({ ...d, endsAt: e.target.value })}
              />
            </Field>
          </div>
          <Field label="People needed" htmlFor="slot-capacity" error={errorFor("capacity")}>
            <Input
              id="slot-capacity"
              type="number"
              inputMode="numeric"
              min={1}
              max={200}
              value={d.capacity}
              onChange={(e) => setD({ ...d, capacity: e.target.value })}
              className="w-32"
            />
          </Field>
          <button type="submit" hidden />
        </form>
      </Sheet>
    </>
  );
}
