"use client";
import { Search, UserPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Chip } from "@/components/ui/chip";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { pluralise } from "@/lib/format";
import { ASSIGN_GROUP_LABELS, ASSIGN_GROUPS, type AssignGroup } from "@/lib/schemas/resources";
import { yearLabel } from "@/lib/tiers";
import { useAction } from "@/lib/use-action";
import { assignResource } from "@/server/actions/resources";
import type { AssignOption } from "@/server/data/resources";

/**
 * Assign a resource to "all 1st years", "all co-heads" or picked people (module 05). The server
 * resolves groups itself; the counts here are a preview. People who already have it show
 * "Already assigned" and are skipped silently.
 */
export function AssignSheet({
  resourceId,
  title,
  options,
  today,
}: {
  resourceId: string;
  title: string;
  options: AssignOption[];
  today: string;
}) {
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState<AssignGroup>("first_years");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [due, setDue] = useState("");
  const { run, pending, errorFor } = useAction(assignResource);

  const inGroup = useMemo(() => {
    if (group === "custom") return options.filter((o) => picked.has(o.id));
    return options.filter((o) => (group === "first_years" ? o.tier === "member" : o.tier === "core"));
  }, [group, options, picked]);
  const fresh = inGroup.filter((o) => !o.assigned);
  const already = inGroup.length - fresh.length;
  const needle = q.trim().toLowerCase();
  const visible = needle ? options.filter((o) => o.name.toLowerCase().includes(needle)) : options;

  function reset() {
    setGroup("first_years");
    setPicked(new Set());
    setQ("");
    setDue("");
  }

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)} className="w-full">
        <UserPlus aria-hidden /> Assign
      </Button>
      <Sheet
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) reset();
        }}
        title="Assign this resource"
        description={title}
        footer={
          <div className="flex flex-col gap-2">
            <p className="tabular text-sm text-fg-subtle" aria-live="polite">
              {inGroup.length === 0
                ? group === "custom"
                  ? "Pick at least one person."
                  : "Nobody in that group right now."
                : `${pluralise(fresh.length, "person", "people")} will get it${already ? ` · ${already} already assigned` : ""}`}
            </p>
            <Button
              disabled={pending || fresh.length === 0}
              onClick={() =>
                void run(
                  {
                    resourceId,
                    group,
                    memberIds: group === "custom" ? [...picked] : [],
                    dueDate: due || undefined,
                  },
                  {
                    onSuccess: (data) => {
                      toast.success(
                        `Assigned to ${pluralise(data.assigned, "person", "people")}.${data.skipped ? ` ${data.skipped} already had it.` : ""}`,
                      );
                      setOpen(false);
                      reset();
                    },
                  },
                )
              }
            >
              {pending
                ? "Assigning…"
                : fresh.length
                  ? `Assign to ${pluralise(fresh.length, "person", "people")}`
                  : "Assign"}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-5">
          <Segmented
            label="Who"
            value={group}
            onValueChange={setGroup}
            className="w-full"
            options={ASSIGN_GROUPS.map((g) => ({
              value: g,
              label: g === "first_years" ? "1st years" : g === "core" ? "Co-heads" : "Pick",
            }))}
          />
          <p className="-mt-2 text-sm text-fg-muted">{ASSIGN_GROUP_LABELS[group]}</p>

          {group === "custom" ? (
            <div className="flex flex-col gap-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle"
                  aria-hidden
                />
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search people"
                  aria-label="Search people"
                  className="pl-9"
                />
              </div>
              {errorFor("memberIds") ? (
                <p role="alert" className="text-sm text-danger">
                  {errorFor("memberIds")}
                </p>
              ) : null}
              <ul className="flex max-h-80 flex-col overflow-y-auto rounded-xl border border-border">
                {visible.map((o) => {
                  const checked = picked.has(o.id);
                  return (
                    <li key={o.id} className="border-b border-border last:border-0">
                      <label className="flex min-h-14 cursor-pointer items-center gap-3 px-3 py-2">
                        <Checkbox
                          checked={o.assigned || checked}
                          disabled={o.assigned}
                          onCheckedChange={(v) =>
                            setPicked((s) => {
                              const next = new Set(s);
                              if (v === true) next.add(o.id);
                              else next.delete(o.id);
                              return next;
                            })
                          }
                          aria-label={o.name}
                        />
                        <Avatar name={o.name} src={o.avatarUrl} size="sm" />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-sm font-medium">{o.name}</span>
                          <span className="text-xs text-fg-subtle">{yearLabel(o.yearOfStudy)}</span>
                        </span>
                        {o.assigned ? <Chip tone="neutral">Already assigned</Chip> : null}
                      </label>
                    </li>
                  );
                })}
                {visible.length === 0 ? (
                  <li className="px-3 py-6 text-center text-sm text-fg-subtle">No one matches that.</li>
                ) : null}
              </ul>
            </div>
          ) : null}

          <Field
            label="Due"
            htmlFor="assign-due"
            optional
            error={errorFor("dueDate")}
            hint="Shows on their checklist. No due date is fine too."
          >
            <Input
              id="assign-due"
              type="date"
              min={today}
              value={due}
              onChange={(e) => setDue(e.target.value)}
            />
          </Field>
        </div>
      </Sheet>
    </>
  );
}
