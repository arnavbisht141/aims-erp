"use client";
import { CircleAlert, CircleCheck, FileUp } from "lucide-react";
import { useState } from "react";
import { CopyButton } from "@/components/shared/copy-button";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { pluralise } from "@/lib/format";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";
import { importProjects } from "@/server/actions/projects";
import type { ImportPreviewRow } from "./import-parse";

/** Paste CSV → check rows (a dry run on the server) → import the valid ones. Re-running is safe. */
export function ProjectImportForm({ template }: { template: string }) {
  const [csv, setCsv] = useState("");
  const [preview, setPreview] = useState<ImportPreviewRow[] | null>(null);
  const [checkedCsv, setCheckedCsv] = useState("");
  const { run, pending, errorFor } = useAction(importProjects);
  const valid = preview?.filter((r) => r.errors.length === 0).length ?? 0;
  const stale = preview !== null && checkedCsv !== csv;

  return (
    <div className="flex flex-col gap-6">
      <Field
        label="CSV"
        htmlFor="import-csv"
        error={errorFor("csv")}
        hint="Header row first. Columns: title, kind, status, lead_emails, member_emails, links, tagline, tags."
      >
        <Textarea
          id="import-csv"
          value={csv}
          onChange={(e) => setCsv(e.target.value)}
          spellCheck={false}
          className="min-h-48 font-mono text-xs sm:text-xs"
          placeholder={template}
        />
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          disabled={pending || !csv.trim()}
          onClick={() =>
            void run(
              { csv, dryRun: true },
              {
                onSuccess: (d) => {
                  setPreview(d.rows);
                  setCheckedCsv(csv);
                },
              },
            )
          }
        >
          <FileUp /> Check rows
        </Button>
        <Button
          disabled={pending || !preview || stale || valid === 0}
          onClick={() =>
            void run(
              { csv, dryRun: false },
              {
                success: (d) => `Imported ${pluralise(d.created, "project")}.`,
                onSuccess: (d) => setPreview(d.rows),
              },
            )
          }
        >
          {pending ? "Working…" : `Import ${pluralise(valid, "project")}`}
        </Button>
        <span className="ml-auto inline-flex items-center gap-1 text-sm text-fg-subtle">
          Template <CopyButton value={template} label="template" />
        </span>
      </div>
      {stale ? (
        <p className="text-sm text-warning">The CSV changed since you checked it. Check the rows again.</p>
      ) : null}

      {preview ? (
        <section aria-live="polite">
          <p className="mb-3 text-sm text-fg-muted">
            {valid} of {preview.length} rows are good to go. Rows with problems are skipped, and a title that
            already exists is never duplicated.
          </p>
          <ul className="flex flex-col gap-2">
            {preview.map((r) => {
              const ok = r.errors.length === 0;
              return (
                <li
                  key={r.line}
                  className={cn(
                    "rounded-xl border p-3",
                    ok ? "border-border bg-surface" : "border-danger/40 bg-danger-soft/40",
                  )}
                >
                  <div className="flex items-start gap-2">
                    {ok ? (
                      <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-label="Valid" />
                    ) : (
                      <CircleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-label="Has problems" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">
                        <span className="tabular text-fg-subtle">Line {r.line} · </span>
                        {r.title || "Untitled"}
                      </p>
                      <p className="text-xs text-fg-subtle">
                        {r.kind} · {r.status} · leads: {r.leads.join(", ") || "none"}
                        {r.members.length ? ` · team: ${r.members.join(", ")}` : ""}
                        {r.links ? ` · ${pluralise(r.links, "link")}` : ""}
                      </p>
                      {r.errors.length ? (
                        <ul className="mt-1 list-disc pl-4 text-sm text-danger">
                          {r.errors.map((e) => (
                            <li key={e}>{e}</li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
