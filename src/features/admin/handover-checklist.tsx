"use client";
import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { HANDOVER_ITEMS, type HandoverItemId } from "@/lib/settings";
import { useAction } from "@/lib/use-action";
import { recordHandover, saveHandoverItem } from "@/server/actions/admin";
import { cn } from "@/lib/utils";
import { ConfirmButton } from "./confirm-button";

type ItemState = Partial<Record<HandoverItemId, { done: boolean; note: string }>>;

/** The yearly checklist from docs/04 §6. Ticks save at once; notes save when you leave the box. */
export function HandoverChecklist({
  items,
  version,
}: {
  items: ItemState;
  /** Changes when a handover is recorded, to reset local state. */ version: string;
}) {
  const done = HANDOVER_ITEMS.filter((i) => items[i.id]?.done).length;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-fg-muted" aria-live="polite">
        {done} of {HANDOVER_ITEMS.length} done
      </p>
      <ol className="flex flex-col gap-3">
        {HANDOVER_ITEMS.map((item, i) => (
          <HandoverItem key={`${item.id}:${version}`} index={i + 1} item={item} state={items[item.id]} />
        ))}
      </ol>
      <RecordHandover ready={done === HANDOVER_ITEMS.length} />
    </div>
  );
}

function HandoverItem({
  index,
  item,
  state,
}: {
  index: number;
  item: (typeof HANDOVER_ITEMS)[number];
  state?: { done: boolean; note: string };
}) {
  const act = useAction(saveHandoverItem);
  const [checked, setChecked] = useState(state?.done ?? false);
  const [note, setNote] = useState(state?.note ?? "");
  const [savedNote, setSavedNote] = useState(state?.note ?? "");
  const boxId = `handover-${item.id}`;

  function save(nextDone: boolean, nextNote: string) {
    void act
      .run(
        { itemId: item.id, done: nextDone, note: nextNote },
        {
          onSuccess: () => setSavedNote(nextNote),
        },
      )
      .then((res) => {
        if (!res.ok) setChecked(state?.done ?? false);
      });
  }

  return (
    <li className={cn("rounded-xl border border-border bg-surface p-4", checked && "bg-surface-sunken")}>
      <div className="flex items-start gap-3">
        <Checkbox
          id={boxId}
          className="mt-0.5 size-6"
          checked={checked}
          disabled={act.pending}
          onCheckedChange={(v) => {
            const next = v === true;
            setChecked(next);
            save(next, note);
          }}
        />
        <div className="min-w-0 flex-1">
          <label
            htmlFor={boxId}
            className={cn(
              "block cursor-pointer font-medium",
              checked && "text-fg-muted line-through decoration-fg-subtle",
            )}
          >
            <span className="tabular mr-1 text-fg-subtle">{index}.</span>
            {item.title}
          </label>
          <p className="mt-1 text-sm text-pretty text-fg-muted">{item.body}</p>
          <Field
            label="Notes"
            htmlFor={`${boxId}-note`}
            optional
            className="mt-3"
            error={act.errorFor("note")}
          >
            <Textarea
              id={`${boxId}-note`}
              className="min-h-16"
              value={note}
              placeholder="Where the logins live, who still needs access…"
              onChange={(e) => setNote(e.target.value)}
              onBlur={() => {
                if (note !== savedNote) save(checked, note);
              }}
            />
          </Field>
        </div>
      </div>
    </li>
  );
}

function RecordHandover({ ready }: { ready: boolean }) {
  const act = useAction(recordHandover);
  const [note, setNote] = useState("");
  return (
    <div className="mt-2 flex flex-col gap-3 rounded-xl border border-border p-4">
      <h2 className="text-base font-semibold">Record the handover</h2>
      <p className="text-sm text-fg-muted">
        Saves this checklist, your note and the current tech admins to the audit log, then unticks everything
        for next year. Notes stay.
      </p>
      <Field label="Note for the record" htmlFor="handover-note" optional error={act.errorFor("note")}>
        <Textarea
          id="handover-note"
          className="min-h-20"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
      <div>
        <ConfirmButton
          danger={false}
          variant={ready ? "primary" : "secondary"}
          label="Record handover"
          title="Record the handover?"
          body={
            ready
              ? "The checklist goes to the audit log and resets for next year."
              : "Some items aren't ticked. You can still record it; the log will show what was left."
          }
          confirmLabel="Record it"
          run={async () =>
            (
              await act.run(
                { note },
                { success: "Handover recorded. See you next year.", onSuccess: () => setNote("") },
              )
            ).ok
          }
        />
      </div>
    </div>
  );
}
