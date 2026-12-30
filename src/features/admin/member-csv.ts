import { z } from "zod";
import { emailField, normalisePhone } from "@/lib/validation";

/**
 * Member roster CSV (docs/modules/11 "CSV import rules"). Pure: parsing and per-row validation run
 * the same way in tests and on the server. Comparing rows against the database (create vs update)
 * happens in the server action, which owns the DB.
 *
 * Columns: name, email, alt_emails (semicolon-separated), grad_year, roll_no, phone, title.
 */

export class CsvError extends Error {}

/**
 * RFC 4180-ish parser: comma-separated, double-quoted fields with "" escapes, CRLF or LF line
 * endings, an optional UTF-8 BOM (Excel adds one). Blank lines are skipped. We write our own rather
 * than add a dependency because the format is tiny and the edge cases are easy to test.
 */
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let fieldWasQuoted = false;

  const endField = () => {
    row.push(fieldWasQuoted ? field : field.trim());
    field = "";
    fieldWasQuoted = false;
  };
  const endRow = () => {
    endField();
    if (!(row.length === 1 && row[0] === "")) rows.push(row);
    row = [];
  };

  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
      continue;
    }
    if (fieldWasQuoted && (c === " " || c === "\t")) continue; // spaces after a closing quote
    if (c === '"' && field.trim() === "" && !fieldWasQuoted) {
      inQuotes = true;
      fieldWasQuoted = true;
      field = "";
    } else if (c === ",") {
      endField();
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      endRow();
    } else {
      field += c;
    }
  }
  if (inQuotes) throw new CsvError('A quoted value never closes. Look for a stray " in the file.');
  if (field !== "" || row.length > 0 || fieldWasQuoted) endRow();
  return rows;
}

export const CSV_COLUMNS = ["name", "email", "alt_emails", "grad_year", "roll_no", "phone", "title"] as const;
export type CsvColumn = (typeof CSV_COLUMNS)[number];
const REQUIRED: CsvColumn[] = ["name", "email", "grad_year"];
const ALIASES: Record<string, CsvColumn> = {
  full_name: "name",
  primary_email: "email",
  alternate_emails: "alt_emails",
  alt_email: "alt_emails",
  other_emails: "alt_emails",
  graduation_year: "grad_year",
  gradyear: "grad_year",
  roll_number: "roll_no",
  rollno: "roll_no",
  mobile: "phone",
  whatsapp: "phone",
};
export const MAX_IMPORT_ROWS = 1000;

export type MemberCsvRow = {
  name: string;
  email: string;
  altEmails: string[];
  gradYear: number;
  rollNo: string | null;
  phone: string | null;
  title: string | null;
};

export type ParsedMemberRow = {
  /** 1-based line number in the file, counting the header as line 1. */
  line: number;
  raw: Partial<Record<CsvColumn, string>>;
  data: MemberCsvRow | null;
  errors: string[];
};

export type ParsedMemberCsv = { rows: ParsedMemberRow[]; fileErrors: string[]; ignoredColumns: string[] };

function normaliseHeader(h: string): string {
  const k = h
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  return ALIASES[k] ?? k;
}

const emailCheck = emailField;
const gradYearCheck = z.coerce.number().int().min(2000).max(2100);

export function parseMemberCsv(text: string): ParsedMemberCsv {
  let table: string[][];
  try {
    table = parseCsv(text);
  } catch (err) {
    return {
      rows: [],
      fileErrors: [err instanceof CsvError ? err.message : "We couldn't read that file as CSV."],
      ignoredColumns: [],
    };
  }
  if (table.length === 0) return { rows: [], fileErrors: ["The file is empty."], ignoredColumns: [] };

  const header = table[0]!.map(normaliseHeader);
  const index = new Map<CsvColumn, number>();
  const ignoredColumns: string[] = [];
  header.forEach((h, i) => {
    if ((CSV_COLUMNS as readonly string[]).includes(h) && !index.has(h as CsvColumn))
      index.set(h as CsvColumn, i);
    else if (h) ignoredColumns.push(table[0]![i]!.trim());
  });
  const missing = REQUIRED.filter((c) => !index.has(c));
  if (missing.length) {
    return {
      rows: [],
      fileErrors: [
        `The first row must be a header with ${missing.map((m) => `“${m}”`).join(", ")}. Expected columns: ${CSV_COLUMNS.join(", ")}.`,
      ],
      ignoredColumns,
    };
  }
  const body = table.slice(1);
  if (body.length === 0)
    return { rows: [], fileErrors: ["There are no member rows under the header."], ignoredColumns };
  if (body.length > MAX_IMPORT_ROWS) {
    return {
      rows: [],
      fileErrors: [`That's ${body.length} rows. Import at most ${MAX_IMPORT_ROWS} at a time.`],
      ignoredColumns,
    };
  }

  const seenEmail = new Map<string, number>();
  const seenRoll = new Map<string, number>();
  const rows: ParsedMemberRow[] = body.map((cells, i) => {
    const line = i + 2;
    const raw: Partial<Record<CsvColumn, string>> = {};
    for (const [col, idx] of index) raw[col] = (cells[idx] ?? "").trim();
    const errors: string[] = [];

    const name = (raw.name ?? "").replace(/\s+/g, " ");
    if (!name) errors.push("Name is missing.");
    else if (name.length > 80) errors.push("Name is longer than 80 characters.");

    const email = emailCheck.safeParse(raw.email ?? "");
    if (!email.success) errors.push(raw.email ? `“${raw.email}” isn't a valid email.` : "Email is missing.");

    const altEmails: string[] = [];
    for (const part of (raw.alt_emails ?? "").split(/[;\n]/)) {
      const v = part.trim();
      if (!v) continue;
      const r = emailCheck.safeParse(v);
      if (!r.success) errors.push(`Alternate email “${v}” isn't valid.`);
      else if (r.data !== (email.success ? email.data : "") && !altEmails.includes(r.data))
        altEmails.push(r.data);
    }
    if (altEmails.length > 6) errors.push("Keep alternate emails to 6.");

    const gy = gradYearCheck.safeParse(raw.grad_year ?? "");
    if (!raw.grad_year) errors.push("Grad year is missing.");
    else if (!gy.success) errors.push(`Grad year “${raw.grad_year}” should be a year like 2029.`);

    const rollNo = raw.roll_no ? raw.roll_no.toUpperCase().replace(/\s+/g, "") : null;
    if (rollNo && rollNo.length > 24) errors.push("Roll number looks too long.");

    let phone: string | null = null;
    if (raw.phone) {
      phone = normalisePhone(raw.phone);
      if (!phone) errors.push(`Phone “${raw.phone}” should be 10 digits or start with a country code.`);
    }

    const title = raw.title ? raw.title.slice(0, 60) : null;

    // Never two rows for one person: every email and roll number appears once per file.
    for (const e of [...(email.success ? [email.data] : []), ...altEmails]) {
      const first = seenEmail.get(e);
      if (first !== undefined) errors.push(`${e} is also on line ${first}.`);
      else seenEmail.set(e, line);
    }
    if (rollNo) {
      const first = seenRoll.get(rollNo);
      if (first !== undefined) errors.push(`Roll number ${rollNo} is also on line ${first}.`);
      else seenRoll.set(rollNo, line);
    }

    const data: MemberCsvRow | null =
      errors.length === 0 && email.success && gy.success
        ? { name, email: email.data, altEmails, gradYear: gy.data, rollNo, phone, title }
        : null;
    return { line, raw, data, errors };
  });
  return { rows, fileErrors: [], ignoredColumns };
}

/** What the import would do to one row, after comparing it with the roster. */
export type ImportChange = {
  field: "name" | "gradYear" | "rollNo" | "phone" | "title";
  label: string;
  from: string | null;
  to: string;
};
export type ImportPreviewRow = {
  line: number;
  name: string;
  email: string;
  action: "create" | "update" | "unchanged" | "error";
  memberId: string | null;
  changes: ImportChange[];
  addEmails: string[];
  errors: string[];
};
export type ImportPreview = {
  rows: ImportPreviewRow[];
  counts: { create: number; update: number; unchanged: number; error: number };
  fileErrors: string[];
  ignoredColumns: string[];
  committed: boolean;
};

export const CHANGE_LABELS: Record<ImportChange["field"], string> = {
  name: "Name",
  gradYear: "Grad year",
  rollNo: "Roll no.",
  phone: "Phone",
  title: "Title",
};
