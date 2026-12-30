"use client";
import { ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { RichText } from "@/components/shared/rich-text";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { hostname } from "@/lib/format";
import { useAction } from "@/lib/use-action";
import { addMeetDocument, removeMeetDocument, saveMinutes } from "@/server/actions/meets";
import { DOC_KIND_LABELS, DOC_KINDS } from "./schemas";

type Doc = { id: string; title: string; url: string; kind: string };

/** Minutes (markdown-lite) and linked docs on a meet. Links only, no uploads [Open C14]. */
export function MinutesAndDocs({
  meetId,
  minutes,
  documents,
  canEdit,
}: {
  meetId: string;
  minutes: string | null;
  documents: Doc[];
  canEdit: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(minutes ?? "");
  const save = useAction(saveMinutes);

  return (
    <div className="flex flex-col gap-6">
      <div>
        {editing ? (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void save.run(
                { meetId, bodyMd: body },
                { success: "Minutes saved.", onSuccess: () => setEditing(false) },
              );
            }}
          >
            <Field
              label="Minutes"
              htmlFor="mm-body"
              hint="Use - for bullets and **bold**. Links turn clickable."
              error={save.errorFor("bodyMd")}
            >
              <Textarea
                id="mm-body"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={10}
                placeholder={"Decisions\n- Hackathon moves to March\n\nAction items\n- Riya: book the hall"}
              />
            </Field>
            <div className="flex gap-2">
              <Button type="submit" disabled={save.pending}>
                {save.pending ? "Saving…" : "Save minutes"}
              </Button>
              <Button variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : minutes ? (
          <div className="flex flex-col gap-3">
            <RichText text={minutes} className="text-fg" />
            {canEdit ? (
              <Button variant="ghost" size="sm" className="self-start" onClick={() => setEditing(true)}>
                <Pencil /> Edit minutes
              </Button>
            ) : null}
          </div>
        ) : canEdit ? (
          <Button variant="secondary" onClick={() => setEditing(true)}>
            <Pencil /> Write minutes
          </Button>
        ) : (
          <p className="text-sm text-fg-subtle">No minutes yet.</p>
        )}
      </div>
      <DocumentLinks meetId={meetId} documents={documents} canEdit={canEdit} />
    </div>
  );
}

function DocumentLinks({
  meetId,
  documents,
  canEdit,
}: {
  meetId: string;
  documents: Doc[];
  canEdit: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [kind, setKind] = useState<(typeof DOC_KINDS)[number]>("slides");
  const add = useAction(addMeetDocument);
  const remove = useAction(removeMeetDocument);
  return (
    <div className="flex flex-col gap-3">
      {documents.length ? (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
          {documents.map((d) => (
            <li key={d.id} className="flex min-h-14 items-center gap-3 px-4 py-2">
              <a
                href={d.url}
                target="_blank"
                rel="noreferrer"
                className="flex min-w-0 flex-1 flex-col hover:underline"
              >
                <span className="truncate text-sm font-medium">{d.title}</span>
                <span className="truncate text-sm text-fg-subtle">
                  {DOC_KIND_LABELS[d.kind as keyof typeof DOC_KIND_LABELS] ?? "Link"} · {hostname(d.url)}
                </span>
              </a>
              <ExternalLink className="size-4 shrink-0 text-fg-subtle" aria-hidden />
              {canEdit ? (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove ${d.title}`}
                  disabled={remove.pending}
                  onClick={() => void remove.run({ documentId: d.id }, { success: "Link removed." })}
                >
                  <Trash2 />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : !canEdit ? (
        <p className="text-sm text-fg-subtle">No slides or recordings linked.</p>
      ) : null}
      {canEdit && adding ? (
        <form
          className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void add.run(
              { meetId, title, url, kind },
              {
                success: "Link added.",
                onSuccess: () => {
                  setTitle("");
                  setUrl("");
                  setAdding(false);
                },
              },
            );
          }}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[160px_1fr]">
            <Field label="Kind" htmlFor="doc-kind">
              <Select
                id="doc-kind"
                value={kind}
                onChange={(e) => setKind(e.target.value as (typeof DOC_KINDS)[number])}
              >
                {DOC_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {DOC_KIND_LABELS[k]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Name" htmlFor="doc-title" error={add.errorFor("title")}>
              <Input
                id="doc-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Workshop slides"
              />
            </Field>
          </div>
          <Field label="Link" htmlFor="doc-url" error={add.errorFor("url")}>
            <Input
              id="doc-url"
              inputMode="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://drive.google.com/…"
            />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" disabled={add.pending}>
              {add.pending ? "Adding…" : "Add link"}
            </Button>
            <Button variant="ghost" onClick={() => setAdding(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : canEdit ? (
        <Button variant="secondary" size="sm" className="self-start" onClick={() => setAdding(true)}>
          <Plus /> Add a link
        </Button>
      ) : null}
    </div>
  );
}
