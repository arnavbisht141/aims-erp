"use client";
import { Check, CheckCheck, Search, UserPlus, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";
import { finalizeMeet, setAttendance } from "@/server/actions/attendance";
import type { MarkingRow } from "@/server/data/attendance";
import { MemberPicker, type PickPerson } from "./member-picker";

type Mark = "present" | "absent" | "unmarked";

/**
 * Manual marking (docs/modules/02 §3.4): big Present/Absent toggles, "Mark everyone present" with
 * Undo, live counts. Each tap saves straight away; the server re-renders the list as the truth.
 */
export function ManualMarking({
  meetId,
  rows,
  people,
  completed,
}: {
  meetId: string;
  rows: MarkingRow[];
  people: PickPerson[];
  completed: boolean;
}) {
  const [pending, setPending] = useState<Record<string, Mark>>({});
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const mark = useAction(setAttendance);
  const finish = useAction(finalizeMeet);

  const statusOf = (r: MarkingRow): Mark => pending[r.id] ?? r.status ?? "unmarked";
  const counts = { present: 0, absent: 0, unmarked: 0 };
  for (const r of rows) counts[statusOf(r)]++;
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? rows.filter((r) => r.name.toLowerCase().includes(needle)) : rows;
  }, [rows, q]);
  const onList = useMemo(() => new Set(rows.map((r) => r.id)), [rows]);

  function save(
    marks: { memberId: string; status: Mark }[],
    opts: { toastText?: string; undo?: { memberId: string; status: Mark }[] } = {},
  ) {
    setPending((p) => ({ ...p, ...Object.fromEntries(marks.map((m) => [m.memberId, m.status])) }));
    void mark.run({ meetId, marks }).then((res) => {
      setPending((p) => {
        const next = { ...p };
        for (const m of marks) delete next[m.memberId];
        return next;
      });
      if (res.ok && opts.toastText) {
        const undo = opts.undo;
        toast(
          opts.toastText,
          undo
            ? { action: { label: "Undo", onClick: () => save(undo, { toastText: "Undone." }) } }
            : undefined,
        );
      }
    });
  }

  function toggle(r: MarkingRow, next: "present" | "absent") {
    save([{ memberId: r.id, status: statusOf(r) === next ? "unmarked" : next }]);
  }

  function markAllPresent() {
    const targets = rows.filter((r) => statusOf(r) === "unmarked");
    if (!targets.length) return;
    save(
      targets.map((r) => ({ memberId: r.id, status: "present" as const })),
      {
        toastText: `Marked ${targets.length} present.`,
        undo: targets.map((r) => ({ memberId: r.id, status: "unmarked" as const })),
      },
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle"
            aria-hidden
          />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Find someone"
            aria-label="Find someone"
            className="h-11 w-full rounded-lg border border-border bg-surface pr-3 pl-9 text-base placeholder:text-fg-subtle focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/25 focus-visible:outline-none sm:text-sm"
          />
        </div>
        <Button variant="secondary" onClick={markAllPresent} disabled={counts.unmarked === 0 || mark.pending}>
          <CheckCheck />{" "}
          {counts.present + counts.absent === 0 ? "Mark everyone present" : "Mark the rest present"}
        </Button>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border-strong p-6 text-center text-sm text-fg-muted">
          Nobody is expected at this meet. Add the people who came below.
        </p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
          {shown.map((r) => {
            const s = statusOf(r);
            return (
              <li key={r.id} className="flex items-center gap-3 px-3 py-2 sm:px-4">
                <Avatar name={r.name} src={r.avatarUrl} size="sm" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium">{r.name}</span>
                  <span className="truncate text-sm text-fg-subtle">
                    {r.year}
                    {!r.expected ? " · extra" : ""}
                  </span>
                </span>
                <div className="flex shrink-0 gap-1" role="group" aria-label={`Attendance for ${r.name}`}>
                  <button
                    type="button"
                    aria-pressed={s === "present"}
                    onClick={() => toggle(r, "present")}
                    className={cn(
                      "inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors",
                      s === "present"
                        ? "border-success bg-success-soft text-success"
                        : "border-border text-fg-muted hover:border-border-strong",
                    )}
                  >
                    <Check className="size-4" aria-hidden />
                    <span className="hidden sm:inline">Present</span>
                    <span className="sr-only sm:hidden">Present</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={s === "absent"}
                    onClick={() => toggle(r, "absent")}
                    className={cn(
                      "inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors",
                      s === "absent"
                        ? "border-danger bg-danger-soft text-danger"
                        : "border-border text-fg-muted hover:border-border-strong",
                    )}
                  >
                    <X className="size-4" aria-hidden />
                    <span className="hidden sm:inline">Absent</span>
                    <span className="sr-only sm:hidden">Absent</span>
                  </button>
                </div>
              </li>
            );
          })}
          {shown.length === 0 ? (
            <li className="px-4 py-6 text-center text-sm text-fg-subtle">
              Nobody by that name on this list.
            </li>
          ) : null}
        </ul>
      )}

      {adding ? (
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="mb-2 text-sm font-medium">Someone came who wasn&apos;t expected?</p>
          <MemberPicker
            people={people}
            exclude={onList}
            autoFocus
            onPick={(p) => {
              save([{ memberId: p.id, status: "present" }], { toastText: `${p.name} marked present.` });
              setAdding(false);
            }}
          />
        </div>
      ) : (
        <Button variant="ghost" className="self-start" onClick={() => setAdding(true)}>
          <UserPlus /> Add someone who came
        </Button>
      )}

      <div
        className="sticky bottom-20 z-10 -mx-4 flex flex-col gap-3 border-t border-border bg-bg/95 px-4 py-3 backdrop-blur sm:flex-row sm:items-center sm:justify-between lg:bottom-0"
        aria-live="polite"
      >
        <div className="tabular flex flex-wrap gap-2 text-sm">
          <Chip tone="success">{counts.present} present</Chip>
          <Chip tone="danger">{counts.absent} absent</Chip>
          <Chip tone="neutral">{counts.unmarked} unmarked</Chip>
        </div>
        <Button
          disabled={finish.pending || mark.pending}
          onClick={() =>
            void finish.run(
              { meetId },
              {
                success: (d) => `Attendance saved: ${d.present} present, ${d.absent} absent.`,
                redirectTo: `/meets/${meetId}`,
              },
            )
          }
        >
          {finish.pending
            ? "Saving…"
            : counts.unmarked
              ? `Done: mark ${counts.unmarked} absent`
              : completed
                ? "Done"
                : "Finish"}
        </Button>
      </div>
    </div>
  );
}
