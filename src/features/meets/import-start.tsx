"use client";
import { FileUp } from "lucide-react";
import { useRef, useState, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { useAction } from "@/lib/use-action";
import { startImport, startMigrationImport } from "@/server/actions/attendance";
import { MAX_PDF_BYTES } from "./schemas";

const PASTE_EXAMPLE = `1. Arjun Nair
2. sara khan ✓
Dev Khanna - 2K24/CO/112
meher.gill@example.com
Riya M, Kabir Sethi`;

const CSV_EXAMPLE = `meet title,date,type,member email or roll no,status
GBM #4,2026-09-12,gbm,arjun.nair@example.com,present
GBM #4,2026-09-12,gbm,2K24/CO/112,absent`;

/** Step 1 of an import: paste text or upload a file. Nothing is written until the review is committed. */
export function ImportStart({ meetId, online }: { meetId: string; online: boolean }) {
  const [source, setSource] = useState<"text" | "pdf">(online ? "pdf" : "text");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const { run, pending } = useAction(startImport);
  const tooBig = file !== null && file.size > MAX_PDF_BYTES;
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData();
        fd.set("meetId", meetId);
        if (source === "pdf" && file) fd.set("file", file);
        else fd.set("text", text);
        void run(fd, { redirectTo: (d) => `/meets/${d.meetId}/attendance/import/${d.importId}` });
      }}
    >
      <Segmented
        label="Source"
        value={source}
        onValueChange={setSource}
        className="w-full sm:w-auto"
        options={[
          { value: "text", label: "Paste a list" },
          { value: "pdf", label: "Meet report PDF" },
        ]}
      />
      {source === "text" ? (
        <Field
          label="Names, emails or roll numbers"
          htmlFor="imp-text"
          hint="Any layout: one per line, numbered, ticked, or comma-separated. Headings and junk lines are set aside, not lost."
        >
          <Textarea
            id="imp-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={10}
            placeholder={PASTE_EXAMPLE}
            className="font-mono text-sm"
          />
        </Field>
      ) : (
        <FilePick
          file={file}
          onFile={setFile}
          inputRef={input}
          accept="application/pdf,.pdf"
          label="Upload the PDF from the Meet attendance extension"
          hint="Up to 1 MB. Durations decide who counts as present."
        />
      )}
      {tooBig ? (
        <p className="text-sm text-danger">That file is over 1 MB. Paste the names instead.</p>
      ) : null}
      <Button
        type="submit"
        size="lg"
        disabled={pending || tooBig || (source === "text" ? !text.trim() : !file)}
        className="self-start"
      >
        {pending ? "Reading…" : "Match names"}
      </Button>
    </form>
  );
}

export function MigrationStart() {
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const { run, pending } = useAction(startMigrationImport);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData();
        if (file) fd.set("file", file);
        else fd.set("text", text);
        void run(fd, { redirectTo: (d) => `/admin/imports/attendance/${d.importId}` });
      }}
    >
      <FilePick
        file={file}
        onFile={setFile}
        inputRef={input}
        accept=".csv,text/csv"
        label="Upload a CSV"
        hint="Columns: meet title, date, type, member email or roll no, status."
      />
      {!file ? (
        <Field label="Or paste the CSV" htmlFor="mig-text">
          <Textarea
            id="mig-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            placeholder={CSV_EXAMPLE}
            className="font-mono text-sm"
          />
        </Field>
      ) : null}
      <Button type="submit" size="lg" disabled={pending || (!file && !text.trim())} className="self-start">
        {pending ? "Reading…" : "Check the file"}
      </Button>
    </form>
  );
}

function FilePick({
  file,
  onFile,
  inputRef,
  accept,
  label,
  hint,
}: {
  file: File | null;
  onFile: (f: File | null) => void;
  inputRef: RefObject<HTMLInputElement | null>;
  accept: string;
  label: string;
  hint: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">{label}</span>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border-strong bg-surface px-4 py-6 text-center hover:border-accent"
      >
        <FileUp className="size-6 text-fg-subtle" aria-hidden />
        <span className="text-sm font-medium">{file ? file.name : "Choose a file"}</span>
        <span className="text-sm text-fg-subtle">
          {file ? `${Math.max(1, Math.round(file.size / 1024))} KB · tap to change` : hint}
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        aria-label={label}
        onChange={(e) => onFile(e.target.files?.[0] ?? null)}
      />
    </div>
  );
}
