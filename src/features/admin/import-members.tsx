"use client";
import { AlertCircle, Check, FileUp, Minus, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardSection } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { SectionHeader } from "@/components/ui/page-header";
import { useAction } from "@/lib/use-action";
import { importMembers } from "@/server/actions/admin";
import { CSV_COLUMNS, MAX_IMPORT_ROWS, type ImportPreview, type ImportPreviewRow } from "./member-csv";

const TEMPLATE = `${CSV_COLUMNS.join(",")}\nAsha Verma,asha@example.com,asha.v@example.com,2029,2K25/CO/101,9876543210,\n`;
const TEMPLATE_HREF = `data:text/csv;charset=utf-8,${encodeURIComponent(TEMPLATE)}`;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Paste or pick a CSV → "Check" runs a dry run on the server (nothing written) → the preview says
 * exactly what would change → import. Re-checking against the live roster happens again on commit.
 */
export function ImportMembers() {
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const check = useAction(importMembers);
  const commit = useAction(importMembers);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setFileName(file.name);
    setPreview(null);
    setCsv(await file.text());
  }

  function runCheck() {
    void check.run({ csv, commit: false, validOnly: false }, { onSuccess: setPreview });
  }

  function runCommit(validOnly: boolean) {
    void commit.run(
      { csv, fileName: fileName ?? undefined, commit: true, validOnly },
      {
        onSuccess: (p) => setPreview(p),
        success: (p) => `Imported: ${p.counts.create} added, ${p.counts.update} updated.`,
      },
    );
  }

  if (preview?.committed) {
    return (
      <Card>
        <CardSection className="flex flex-col items-start gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-success-soft text-success">
            <Check className="size-5" aria-hidden />
          </span>
          <p className="font-display text-lg font-semibold">Import done</p>
          <p className="text-sm text-fg-muted">
            {plural(preview.counts.create, "member", "members")} added,{" "}
            {plural(preview.counts.update, "member", "members")} updated
            {preview.counts.unchanged ? `, ${preview.counts.unchanged} already up to date` : ""}
            {preview.counts.error ? `. ${plural(preview.counts.error, "row was", "rows were")} skipped` : ""}.
            It&apos;s in the audit log.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href="/admin/members">See members</Link>
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setPreview(null);
                setCsv("");
                setFileName(null);
              }}
            >
              Import another file
            </Button>
          </div>
        </CardSection>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardSection className="flex flex-col gap-4">
          <div className="text-sm text-fg-muted">
            <p>
              Columns: <code className="text-fg">{CSV_COLUMNS.join(", ")}</code>. Only{" "}
              <code className="text-fg">name</code>, <code className="text-fg">email</code> and{" "}
              <code className="text-fg">grad_year</code> are needed. Put extra emails in{" "}
              <code className="text-fg">alt_emails</code>, separated by semicolons. Up to {MAX_IMPORT_ROWS}{" "}
              rows.
            </p>
            <p className="mt-2">
              People already on the list are matched by email and updated; empty cells never wipe what&apos;s
              there.{" "}
              <a
                href={TEMPLATE_HREF}
                download="aims-members-template.csv"
                className="font-medium text-accent-ink hover:underline"
              >
                Download a template
              </a>
              .
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              id="members-csv-file"
              onChange={(e) => void onFile(e.target.files?.[0])}
            />
            <Button variant="secondary" onClick={() => fileRef.current?.click()}>
              <FileUp aria-hidden />
              Choose a CSV file
            </Button>
            {fileName ? <span className="truncate text-sm text-fg-subtle">{fileName}</span> : null}
          </div>
          <Field label="Or paste it here" htmlFor="members-csv" error={check.errorFor("csv")}>
            <Textarea
              id="members-csv"
              className="min-h-40 font-mono text-sm"
              spellCheck={false}
              value={csv}
              placeholder={TEMPLATE}
              onChange={(e) => {
                setCsv(e.target.value);
                setPreview(null);
                setFileName(null);
              }}
            />
          </Field>
          <div>
            <Button onClick={runCheck} disabled={check.pending || !csv.trim()}>
              {check.pending ? "Checking…" : "Check the file"}
            </Button>
          </div>
        </CardSection>
      </Card>

      {preview ? <PreviewView preview={preview} pending={commit.pending} onCommit={runCommit} /> : null}
    </div>
  );
}

function PreviewView({
  preview,
  pending,
  onCommit,
}: {
  preview: ImportPreview;
  pending: boolean;
  onCommit: (validOnly: boolean) => void;
}) {
  const { counts } = preview;
  const writable = counts.create + counts.update;
  const errors = preview.rows.filter((r) => r.action === "error");
  const creates = preview.rows.filter((r) => r.action === "create");
  const updates = preview.rows.filter((r) => r.action === "update");

  if (preview.fileErrors.length) {
    return (
      <div role="alert" className="rounded-xl border border-danger/40 bg-danger-soft p-4 text-sm text-danger">
        {preview.fileErrors.map((e) => (
          <p key={e}>{e}</p>
        ))}
      </div>
    );
  }

  return (
    <section aria-labelledby="import-preview" className="flex flex-col gap-5">
      <div>
        <h2 id="import-preview" className="text-base font-semibold">
          What this import would do
        </h2>
        <p className="mt-1 text-sm text-fg-muted" aria-live="polite">
          {plural(counts.create, "new member", "new members")}, {plural(counts.update, "update", "updates")},{" "}
          {counts.unchanged} unchanged
          {counts.error ? `, ${plural(counts.error, "row", "rows")} with problems` : ""}. Nothing is saved
          yet.
        </p>
        {preview.ignoredColumns.length ? (
          <p className="mt-1 text-sm text-fg-subtle">Ignored columns: {preview.ignoredColumns.join(", ")}.</p>
        ) : null}
      </div>

      {errors.length ? (
        <RowGroup title="Problems" count={errors.length}>
          {errors.map((r) => (
            <PreviewRow
              key={r.line}
              row={r}
              icon={<AlertCircle className="size-4 text-danger" aria-hidden />}
            >
              <ul className="mt-1 list-disc pl-5 text-sm text-danger">
                {r.errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </PreviewRow>
          ))}
        </RowGroup>
      ) : null}

      {creates.length ? (
        <RowGroup title="New members" count={creates.length}>
          {creates.map((r) => (
            <PreviewRow key={r.line} row={r} icon={<Plus className="size-4 text-success" aria-hidden />}>
              {r.addEmails.length > 1 ? (
                <p className="text-sm text-fg-subtle">Also: {r.addEmails.slice(1).join(", ")}</p>
              ) : null}
            </PreviewRow>
          ))}
        </RowGroup>
      ) : null}

      {updates.length ? (
        <RowGroup title="Updates" count={updates.length}>
          {updates.map((r) => (
            <PreviewRow key={r.line} row={r} icon={<Pencil className="size-4 text-info" aria-hidden />}>
              <ul className="mt-1 flex flex-col gap-0.5 text-sm text-fg-muted">
                {r.changes.map((c) => (
                  <li key={c.field}>
                    {c.label}: <span className="text-fg-subtle line-through">{c.from ?? "empty"}</span> →{" "}
                    <span className="text-fg">{c.to}</span>
                  </li>
                ))}
                {r.addEmails.length ? <li>New email: {r.addEmails.join(", ")}</li> : null}
              </ul>
            </PreviewRow>
          ))}
        </RowGroup>
      ) : null}

      {counts.unchanged ? (
        <p className="flex items-center gap-2 text-sm text-fg-subtle">
          <Minus className="size-4" aria-hidden />
          {plural(counts.unchanged, "row matches", "rows match")} the roster already.
        </p>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        {writable === 0 ? (
          <p className="text-sm text-fg-muted">Nothing to import.</p>
        ) : counts.error ? (
          <>
            <Button onClick={() => onCommit(true)} disabled={pending}>
              Import {plural(writable, "valid row", "valid rows")} only
            </Button>
            <p className="text-sm text-fg-subtle">Or fix the file and check it again.</p>
          </>
        ) : (
          <Button onClick={() => onCommit(false)} disabled={pending}>
            {pending ? "Importing…" : `Import ${plural(writable, "row", "rows")}`}
          </Button>
        )}
      </div>
    </section>
  );
}

function RowGroup({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <div>
      <SectionHeader title={title} count={count} />
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
        {children}
      </ul>
    </div>
  );
}

function PreviewRow({
  row,
  icon,
  children,
}: {
  row: ImportPreviewRow;
  icon: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className="flex gap-3 px-4 py-3">
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-sm font-medium">{row.name || "No name"}</span>
          <span className="truncate text-sm text-fg-subtle">{row.email}</span>
          <Chip tone="outline" className="ml-auto">
            Line {row.line}
          </Chip>
        </div>
        {children}
      </div>
    </li>
  );
}
