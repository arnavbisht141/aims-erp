"use client";
import { X } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { useAction } from "@/lib/use-action";
import { createTask, updateTask } from "@/server/actions/tasks";
import type { ContextLink, TaskEditData, TaskFormOptions } from "@/server/data/tasks";
import { TASK_CONTEXT_LABELS, TASK_CONTEXT_TYPES, type TaskContextRef, type TaskContextType } from "./schema";

type Draft = {
  title: string;
  description: string;
  assigneeId: string;
  dueDate: string;
  contextType: TaskContextType | "";
  contextId: string;
};

const PICKABLE = TASK_CONTEXT_TYPES.filter((t) => t !== "resource");

/**
 * Create or edit a task. Without `task.create`, a project lead picks one of their projects and then
 * someone on that team (the server enforces the same rule). A context passed in the URL (e.g. from
 * an event page) shows as a fixed link that can be removed.
 */
export function TaskForm({
  options,
  task,
  prefill,
  viewerId,
}: {
  options: TaskFormOptions;
  task?: TaskEditData;
  /** From the URL (?context=…&assignee=…) or, when editing, the task's current link. */
  prefill?: { context: ContextLink | null; assigneeId?: string };
  viewerId: string;
}) {
  // A context that isn't among the picker's options (a resource, a finished event, something the
  // editor can't open) stays as a fixed chip so saving never silently drops it.
  const initial = prefill?.context ?? null;
  const inOptions = !!initial && options.contexts[initial.type].some((c) => c.id === initial.id);
  const [fixed, setFixed] = useState<ContextLink | null>(initial && !inOptions ? initial : null);
  const [d, setD] = useState<Draft>(() => ({
    title: task?.title ?? "",
    description: task?.description ?? "",
    assigneeId: task?.assigneeId ?? prefill?.assigneeId ?? "",
    dueDate: task?.dueDate ?? "",
    contextType: initial && inOptions ? initial.type : options.canCreateAny ? "" : "project",
    contextId:
      initial && inOptions ? initial.id : options.canCreateAny ? "" : (options.leadProjects[0]?.id ?? ""),
  }));
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const create = useAction(createTask);
  const update = useAction(updateTask);
  const { pending, errorFor } = task ? update : create;

  // Leads without task.create can only assign to the team of the chosen project.
  const assignable = useMemo(() => {
    if (options.canCreateAny) return options.members;
    const team = options.leadProjects.find((p) => p.id === d.contextId)?.teamIds ?? [];
    return options.members.filter((m) => team.includes(m.id));
  }, [options, d.contextId]);

  const context: TaskContextRef | null = fixed
    ? { type: fixed.type, id: fixed.id }
    : d.contextType && d.contextId
      ? { type: d.contextType, id: d.contextId }
      : null;

  function submit() {
    const input = {
      title: d.title,
      description: d.description || undefined,
      assigneeId: d.assigneeId,
      dueDate: d.dueDate || undefined,
      context,
    };
    if (task) {
      void update.run(
        { taskId: task.id, ...input },
        { success: "Task updated.", redirectTo: `/tasks/${task.id}` },
      );
    } else {
      void create.run(input, {
        success: (r) =>
          r.assigneeFirstName
            ? `Task created and assigned to ${r.assigneeFirstName}.`
            : "Task created. It's on your list.",
        redirectTo: (r) => `/tasks?scope=${r.assigneeFirstName ? "created" : "assigned"}&task=${r.id}`,
      });
    }
  }

  const typeChoices = options.canCreateAny
    ? PICKABLE.filter((t) => options.contexts[t].length > 0)
    : (["project"] as const);

  return (
    <form
      className="flex max-w-2xl flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Field label="What needs doing?" htmlFor="task-title" error={errorFor("title")}>
        <Input
          id="task-title"
          value={d.title}
          maxLength={160}
          onChange={(e) => set("title", e.target.value)}
          placeholder="Book the seminar hall for Saturday"
          autoFocus={!task}
        />
      </Field>

      {!options.canCreateAny ? (
        <Field
          label="Project"
          htmlFor="task-project"
          hint="You can assign tasks to people on projects you lead."
        >
          <Select
            id="task-project"
            value={d.contextId}
            onChange={(e) =>
              setD((x) => ({ ...x, contextType: "project", contextId: e.target.value, assigneeId: "" }))
            }
          >
            {options.leadProjects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <Field label="Assign to" htmlFor="task-assignee" error={errorFor("assigneeId")}>
          <Select
            id="task-assignee"
            value={d.assigneeId}
            onChange={(e) => set("assigneeId", e.target.value)}
            aria-invalid={!!errorFor("assigneeId")}
          >
            <option value="">Choose someone</option>
            {assignable.map((m) => (
              <option key={m.id} value={m.id}>
                {m.id === viewerId ? `${m.name} (me)` : m.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Due date" htmlFor="task-due" optional error={errorFor("dueDate")}>
          <Input
            id="task-due"
            type="date"
            value={d.dueDate}
            onChange={(e) => set("dueDate", e.target.value)}
          />
        </Field>
      </div>

      {options.canCreateAny ? (
        <Field
          label="Linked to"
          optional
          error={errorFor("context")}
          hint="Ties the task to a project, meet, event, content item or poll."
        >
          {fixed ? (
            <span className="inline-flex h-11 max-w-full items-center gap-2 self-start rounded-lg border border-border bg-surface pr-1 pl-3 text-sm">
              <span className="text-fg-subtle">{TASK_CONTEXT_LABELS[fixed.type]}:</span>
              <span className="truncate font-medium">{fixed.label}</span>
              <Button variant="ghost" size="icon" aria-label="Remove link" onClick={() => setFixed(null)}>
                <X />
              </Button>
            </span>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
              <Select
                aria-label="Link type"
                value={d.contextType}
                onChange={(e) =>
                  setD((x) => ({ ...x, contextType: e.target.value as TaskContextType | "", contextId: "" }))
                }
              >
                <option value="">Nothing</option>
                {typeChoices.map((t) => (
                  <option key={t} value={t}>
                    {TASK_CONTEXT_LABELS[t]}
                  </option>
                ))}
              </Select>
              {d.contextType ? (
                <Select
                  aria-label={`Which ${TASK_CONTEXT_LABELS[d.contextType].toLowerCase()}`}
                  value={d.contextId}
                  onChange={(e) => set("contextId", e.target.value)}
                >
                  <option value="">Pick one</option>
                  {options.contexts[d.contextType].map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </Select>
              ) : null}
            </div>
          )}
        </Field>
      ) : null}

      <Field
        label="Details"
        htmlFor="task-description"
        optional
        error={errorFor("description")}
        hint="Links, specifics, what “done” looks like."
      >
        <Textarea
          id="task-description"
          value={d.description}
          maxLength={4000}
          onChange={(e) => set("description", e.target.value)}
        />
      </Field>

      <div className="sticky bottom-20 z-10 -mx-4 border-t border-border bg-bg/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 lg:bottom-0">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? "Saving…" : task ? "Save changes" : "Create task"}
        </Button>
      </div>
    </form>
  );
}
