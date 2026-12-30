import { isValidUrl } from "@/lib/validation";
import {
  guessLinkKind,
  MAX_LEADS,
  PROJECT_KINDS,
  PROJECT_LINK_KINDS,
  type ProjectKind,
  type ProjectLinkKind,
} from "./logic";

/**
 * CSV import of ongoing projects (docs/modules/03 §4, D-033). Pure: parses and checks the shape of
 * each row. The server action adds the checks that need the database (emails on the allowlist,
 * titles that already exist) and does the writes.
 *
 * Columns (header row required, any order, case-insensitive):
 *   title*, kind, status, lead_emails*, member_emails, links, tagline, tags
 * - lead_emails: 1–2 emails separated by ";"
 * - member_emails: "email:role" entries separated by ";" where role is member, mentor, or a role
 *   title such as "Frontend" (which means member with that title)
 * - links: URLs separated by ";", optionally "repo=https://…"
 */

export const IMPORT_STATUSES = ["active", "paused", "completed", "archived"] as const;
export type ImportStatus = (typeof IMPORT_STATUSES)[number];

export type ImportMember = { email: string; role: "member" | "mentor"; roleTitle: string | null };

export type ImportRow = {
  line: number;
  title: string;
  tagline: string;
  kind: ProjectKind;
  status: ImportStatus;
  leadEmails: string[];
  members: ImportMember[];
  links: { kind: ProjectLinkKind; url: string }[];
  tags: string[];
  errors: string[];
};

/** What the import preview shows per row (returned by the importProjects action). */
export type ImportPreviewRow = {
  line: number;
  title: string;
  kind: string;
  status: string;
  leads: string[];
  members: string[];
  links: number;
  errors: string[];
};

export const IMPORT_TEMPLATE = [
  "title,kind,status,lead_emails,member_emails,links,tagline,tags",
  '"Mess menu RAG bot",independent,active,ishaan.verma@example.com,"kunal.mehta@example.com:Frontend; omar.sheikh@example.com:mentor","repo=https://github.com/example/mess-bot",Ask the mess menu anything,"LLMs; RAG"',
].join("\n");

/** Minimal RFC 4180 parser: quoted fields, escaped quotes (""), commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
      continue;
    }
    if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

const HEADER_ALIASES: Record<string, string> = {
  title: "title",
  name: "title",
  kind: "kind",
  type: "kind",
  status: "status",
  lead_emails: "lead_emails",
  leads: "lead_emails",
  lead: "lead_emails",
  member_emails: "member_emails",
  members: "member_emails",
  team: "member_emails",
  links: "links",
  link: "links",
  tagline: "tagline",
  tags: "tags",
  tech: "tags",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const splitList = (v: string) =>
  v
    .split(/[;|\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

export function parseProjectImport(text: string): { rows: ImportRow[]; headerError: string | null } {
  const table = parseCsv(text);
  const header = table[0];
  if (!header) return { rows: [], headerError: "The CSV is empty." };
  const cols = header.map(
    (h) =>
      HEADER_ALIASES[
        h
          .trim()
          .toLowerCase()
          .replace(/[\s-]+/g, "_")
      ] ?? null,
  );
  if (!cols.includes("title"))
    return { rows: [], headerError: "Add a header row with at least a “title” column." };
  if (!cols.includes("lead_emails"))
    return { rows: [], headerError: "Add a “lead_emails” column: every project needs a lead." };

  const rows = table.slice(1).map((cells, i): ImportRow => {
    const get = (key: string) => {
      const idx = cols.indexOf(key);
      return idx >= 0 ? (cells[idx] ?? "").trim() : "";
    };
    const errors: string[] = [];
    const title = get("title").replace(/\s+/g, " ");
    if (!title) errors.push("Missing title.");
    else if (title.length > 80) errors.push("Title is over 80 characters.");

    const rawKind = get("kind").toLowerCase() || "independent";
    const kind = (PROJECT_KINDS as readonly string[]).includes(rawKind)
      ? (rawKind as ProjectKind)
      : "independent";
    if (rawKind !== kind)
      errors.push(`Unknown kind “${get("kind")}”. Use independent, assigned or research.`);

    const rawStatus = get("status").toLowerCase() || "active";
    const status = (IMPORT_STATUSES as readonly string[]).includes(rawStatus)
      ? (rawStatus as ImportStatus)
      : "active";
    if (rawStatus !== status)
      errors.push(`Unknown status “${get("status")}”. Use active, paused, completed or archived.`);

    const leadEmails = [
      ...new Set(splitList(get("lead_emails").replace(/,/g, ";")).map((e) => e.toLowerCase())),
    ];
    const members: ImportMember[] = [];
    for (const entry of splitList(get("member_emails"))) {
      const at = entry.indexOf(":");
      const email = (at >= 0 ? entry.slice(0, at) : entry).trim().toLowerCase();
      const roleRaw = at >= 0 ? entry.slice(at + 1).trim() : "";
      const roleKey = roleRaw.toLowerCase();
      if (roleKey === "lead") {
        if (!leadEmails.includes(email)) leadEmails.push(email);
        continue;
      }
      if (members.some((m) => m.email === email)) continue;
      members.push({
        email,
        role: roleKey === "mentor" ? "mentor" : "member",
        roleTitle: roleKey === "mentor" || roleKey === "member" || !roleRaw ? null : roleRaw.slice(0, 60),
      });
    }
    if (leadEmails.length === 0) errors.push("Needs at least one lead email.");
    if (leadEmails.length > MAX_LEADS) errors.push(`At most ${MAX_LEADS} leads.`);
    for (const e of [...leadEmails, ...members.map((m) => m.email)]) {
      if (!EMAIL_RE.test(e)) errors.push(`“${e}” isn't a valid email.`);
    }
    for (const m of members)
      if (leadEmails.includes(m.email)) errors.push(`${m.email} is listed as a lead and a member.`);

    const links: ImportRow["links"] = [];
    for (const entry of splitList(get("links"))) {
      const eq = entry.indexOf("=");
      const maybeKind = eq > 0 ? entry.slice(0, eq).trim().toLowerCase() : "";
      const hasKind = (PROJECT_LINK_KINDS as readonly string[]).includes(maybeKind);
      const url = hasKind ? entry.slice(eq + 1).trim() : entry;
      if (!isValidUrl(url)) {
        errors.push(`“${url}” isn't a full web address.`);
        continue;
      }
      links.push({ kind: hasKind ? (maybeKind as ProjectLinkKind) : guessLinkKind(url), url });
    }

    return {
      line: i + 2,
      title,
      tagline: get("tagline").slice(0, 140),
      kind,
      status,
      leadEmails,
      members,
      links: links.slice(0, 8),
      tags: [...new Set(splitList(get("tags")).map((t) => t.slice(0, 40)))].slice(0, 10),
      errors,
    };
  });
  return { rows, headerError: null };
}
