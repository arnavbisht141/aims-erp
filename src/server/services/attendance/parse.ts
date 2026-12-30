/**
 * Step 2 of the import pipeline (docs/modules/02 §3.1): text → candidate rows. Pure functions, one
 * per source, all producing the same shape so matching and review don't care where rows came from.
 * Anything that isn't a row is surfaced as an "ignored line" with a reason: nothing silently vanishes.
 */

export type CandidateRow = {
  /** Stable within an import: "L12", or "L12.2" for the 2nd name on line 12. */
  key: string;
  /** 1-based line in the source text. */
  line: number;
  raw: string;
  name: string | null;
  email: string | null;
  /** Uppercased with spaces removed, as typed otherwise (e.g. "2K22/CO/101"). */
  rollNo: string | null;
  durationMinutes: number | null;
};

export type IgnoredLine = { line: number; raw: string; reason: string };
export type ParseResult = { rows: CandidateRow[]; ignored: IgnoredLine[]; warnings: string[] };
export type ParseOptions = {
  /** settings.rollNoPattern [Open D7]: written for uppercase input, applied case-insensitively. */
  rollNoPattern: string;
  /** Look for durations ("45 min", "1h 5m", "00:59:25"). On for online meet reports. */
  detectDuration?: boolean;
  /** Report mode: also strip clock times and dates from names and skip report headers/footers. */
  report?: boolean;
};

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;
const HMS_RE = /(?<![\d:])(\d{1,2}):([0-5]\d):([0-5]\d)(?![\d:])(?!\s*[ap]\.?\s?m\b)/gi;
const HOURS_TEXT_RE =
  /\b(\d{1,2})\s*(?:h|hr|hrs|hour|hours)\b\.?\s*(?:(\d{1,2})\s*(?:m|min|mins|minute|minutes)\b\.?)?/gi;
const MINUTES_TEXT_RE = /\b(\d{1,3})\s*(?:m|min|mins|minute|minutes)\b\.?/gi;
const SECONDS_TEXT_RE = /\b\d{1,3}\s*(?:s|sec|secs|seconds)\b\.?/gi;
const CLOCK_RE = /(?<![\d:])(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap])\.?\s?m\b\.?/gi;
const BARE_CLOCK_RE = /(?<![\d:])\d{1,2}:\d{2}(?::\d{2})?(?![\d:])/g;
const DATE_RE = /\b\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}\b/g;
// A month only counts next to a day number, so names like "Mayank" or "Junaid" survive.
const MONTH =
  "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const MONTH_DATE_RE = new RegExp(
  `\\b(?:\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH}\\.?(?:,?\\s+\\d{2,4})?|${MONTH}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?)\\b`,
  "gi",
);
const PHONE_RE = /\+?\d[\d\s-]{8,}\d/g;
const BULLETS_RE = /[•●▪◦·∙✓✔☑✅√✗✘☐☒■□►▶*]/g;
const NUMBERING_RE = /^\s*(?:#|no\.?\s*)?\(?\d{1,4}\s*(?:[.):\]\-–—]+\s*|\s+)/i;
const CELL_SPLIT_RE = /\t|\s{3,}|\s\|\s/;
// Meeting tools tag people: "Sara Khan (Guest)", "Arjun Nair (Host)", "Dev (You)".
const ROLE_TAG_RE = /\(\s*(?:guest|host|co-?host|you|me|organi[sz]er|presenter|external)\s*\)/gi;

const PRESENT_CELL = /^(?:p|present|yes|✓|✔|☑|✅|√)$/i;
const ABSENT_CELL = /^(?:a|absent|no|✗|✘)$/i;
const PRESENT_MARKS = [
  /\(\s*(?:present|p)\s*\)/gi,
  /[-–—|:]\s*(?:present|p)\s*$/i,
  /^\s*(?:present|p)\s*[-–—|:]/i,
  /\bpresent\b/gi,
];
const ABSENT_MARKS = [
  /\(\s*(?:absent|a)\s*\)/i,
  /[-–—|:]\s*(?:absent|a)\s*$/i,
  /^\s*(?:absent|a)\s*[-–—|:]/i,
  /\babsent\b/i,
];

/** Words that make up header rows ("S.No. Name Roll No Email") and list titles. */
const HEADER_VOCAB = new Set(
  (
    "s no sr sl sno srno serial name names full student students participant participants attendee attendees " +
    "attendance list sheet report email e mail id address roll number branch year status present absent total " +
    "count date time duration joined join left leave first last seen in call meeting meet code title remark " +
    "remarks of the and for on mins minutes sign signature contact phone mobile dept department section gbm " +
    "workshop session class lecture day week batch members yr yrs st nd rd th"
  ).split(" "),
);
const REPORT_NOISE_RE =
  /^(?:meeting\s*(?:code|id|link|title)|created(?:\s*(?:on|by|at))?|generated|exported|downloaded|page\s*\d+(?:\s*of\s*\d+)?|https?:|www\.|meet\.google|participants?\s*[:(]|organi[sz]er)/i;

function compileRollRe(pattern: string): RegExp | null {
  try {
    return new RegExp(pattern, "gi");
  } catch {
    return null;
  }
}

const words = (s: string) => s.split(/\s+/).filter(Boolean);
const letterCount = (s: string) => (s.match(/\p{L}/gu) ?? []).length;

/** Minutes from the most plausible duration in a line, or null. */
export function findDuration(text: string): number | null {
  HOURS_TEXT_RE.lastIndex = 0;
  const hm = HOURS_TEXT_RE.exec(text);
  if (hm) return Number(hm[1]) * 60 + (hm[2] ? Number(hm[2]) : 0);
  const hms = [...text.matchAll(HMS_RE)].map((m) =>
    Math.round((Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) / 60),
  );
  // Reports often show join time, leave time and duration: the duration is the smallest.
  if (hms.length) return Math.min(...hms);
  MINUTES_TEXT_RE.lastIndex = 0;
  const min = MINUTES_TEXT_RE.exec(text);
  if (min) return Number(min[1]);
  // Two clock times ("10:02 AM … 11:01 AM") and nothing else: leave − join.
  const clocks = [...text.matchAll(CLOCK_RE)].map((m) => {
    const h = Number(m[1]) % 12;
    return (m[4]?.toLowerCase() === "p" ? h + 12 : h) * 60 + Number(m[2]);
  });
  if (clocks.length === 2 && clocks[1]! > clocks[0]!) return clocks[1]! - clocks[0]!;
  return null;
}

type Extracted = { emails: string[]; rolls: string[]; rest: string };

function extractIds(text: string, rollRe: RegExp | null): Extracted {
  const emails = (text.match(EMAIL_RE) ?? []).map((e) => e.toLowerCase());
  let rest = text.replace(EMAIL_RE, " ");
  const rolls: string[] = [];
  if (rollRe) {
    rest = rest.replace(/\s*\/\s*/g, "/");
    rest = rest.replace(rollRe, (m) => {
      rolls.push(m.toUpperCase().replace(/\s+/g, ""));
      return " ";
    });
    rollRe.lastIndex = 0;
  }
  return { emails, rolls, rest };
}

/** Strip everything that isn't part of a person's name from one cell or line. */
function cleanName(input: string, opts: ParseOptions): string {
  let s = input.replace(ROLE_TAG_RE, " ");
  if (opts.detectDuration || opts.report) {
    s = s
      .replace(HOURS_TEXT_RE, " ")
      .replace(HMS_RE, " ")
      .replace(MINUTES_TEXT_RE, " ")
      .replace(SECONDS_TEXT_RE, " ");
  }
  if (opts.report) s = s.replace(CLOCK_RE, " ").replace(BARE_CLOCK_RE, " ");
  s = s.replace(DATE_RE, " ").replace(MONTH_DATE_RE, " ");
  s = s.replace(NUMBERING_RE, "");
  s = s.replace(BULLETS_RE, " ");
  s = s.replace(PHONE_RE, " ");
  s = s.replace(/[|\t;:,()[\]{}<>"=_~]/g, " ");
  s = s.replace(/(^|\s)[-–—.]+(?=\s|$)/g, " ");
  s = s.replace(/\b\d+\b/g, " ");
  s = s.replace(/\s+/g, " ").trim();
  s = s.replace(/^[-–—.'\s]+|[-–—\s]+$/g, "");
  return s;
}

/** List titles: "Attendance – Workshop: Intro to ML (20 Dec)". No one's name starts with "attendance". */
const TITLE_START_RE = /^\s*attendance\b/i;

function isHeader(text: string): boolean {
  if (TITLE_START_RE.test(text)) return true;
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  return tokens.length > 0 && tokens.every((t) => HEADER_VOCAB.has(t));
}

type Marks = { present: boolean; absent: boolean; text: string };

function stripMarks(text: string): Marks {
  let s = text;
  let absent = false;
  let present = false;
  for (const re of ABSENT_MARKS) {
    if (re.test(s)) {
      absent = true;
      s = s.replace(re, " ");
    }
  }
  for (const re of PRESENT_MARKS) {
    re.lastIndex = 0;
    if (re.test(s)) {
      present = true;
      re.lastIndex = 0;
      s = s.replace(re, " ");
    }
  }
  return { present, absent, text: s };
}

/**
 * Free text from an offline list, typed or OCR'd, any layout [D-019]: one or more names per line,
 * with or without numbering, ticks, emails, roll numbers, "present"/"P" markers or table columns.
 */
export function parseFreeText(text: string, opts: ParseOptions): ParseResult {
  const rollRe = compileRollRe(opts.rollNoPattern);
  const rows: CandidateRow[] = [];
  const ignored: IgnoredLine[] = [];
  const warnings: string[] = [];
  if (!rollRe) warnings.push("The roll-number pattern in settings is invalid, so roll numbers weren't read.");

  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  lines.forEach((rawLine, i) => {
    const lineNo = i + 1;
    const raw = rawLine.replace(/\s+$/, "");
    const trimmed = raw.trim();
    if (!trimmed) return;
    const ignore = (reason: string) => ignored.push({ line: lineNo, raw: trimmed, reason });

    if (opts.report && REPORT_NOISE_RE.test(trimmed)) return ignore("Report header or footer");

    const cells = trimmed
      .split(CELL_SPLIT_RE)
      .map((c) => c.trim())
      .filter(Boolean);
    const ids = extractIds(trimmed, rollRe);
    const duration = opts.detectDuration ? findDuration(trimmed) : null;

    let marks: Marks;
    let nameSource: string[];
    if (cells.length > 1) {
      const markCells = cells.filter((c) => PRESENT_CELL.test(c) || ABSENT_CELL.test(c));
      marks = {
        present: markCells.some((c) => PRESENT_CELL.test(c)),
        absent: markCells.some((c) => ABSENT_CELL.test(c)),
        text: "",
      };
      nameSource = cells.filter((c) => !markCells.includes(c)).map((c) => extractIds(c, rollRe).rest);
    } else {
      marks = stripMarks(ids.rest);
      nameSource = [marks.text];
    }

    if (marks.absent && !marks.present) return ignore("Marked absent in the list");

    // Several names on one line ("Arjun Nair, Sara Khan; Dev"): split only when there's no email
    // or roll number, so "Arjun Nair, 2K22/CO/101" stays one person.
    const single = nameSource.length === 1 ? nameSource[0]! : null;
    if (single !== null && ids.emails.length === 0 && ids.rolls.length === 0 && /[,;]/.test(single)) {
      const parts = single
        .split(/[,;]/)
        .map((p) => cleanName(p, opts))
        .filter((p) => letterCount(p) >= 2);
      if (parts.length > 1 && parts.every((p) => words(p).length <= 4 && !isHeader(p))) {
        parts.forEach((name, j) =>
          rows.push({
            key: `L${lineNo}.${j + 1}`,
            line: lineNo,
            raw: trimmed,
            name,
            email: null,
            rollNo: null,
            durationMinutes: duration,
          }),
        );
        return;
      }
    }

    const names = nameSource
      .map((c) => cleanName(c, opts))
      .filter((c) => letterCount(c) >= 2 && !isHeader(c));
    const name = names[0] ?? null;
    const email = ids.emails[0] ?? null;
    const rollNo = ids.rolls[0] ?? null;

    if (!email && !rollNo) {
      if (isHeader(cleanName(trimmed, { ...opts, report: true })) || (!name && isHeader(trimmed)))
        return ignore("Looks like a heading");
      if (!name) return ignore("No name, email or roll number found");
      if (words(name).length > 5) return ignore("Too long to be a name");
    }
    rows.push({
      key: `L${lineNo}`,
      line: lineNo,
      raw: trimmed,
      name,
      email,
      rollNo,
      durationMinutes: duration,
    });
  });

  return { rows, ignored, warnings };
}

/**
 * The Google Meet attendance extension's PDF [D-018]. No real sample yet [Open D7], so this reads
 * the extracted text best-effort: free-text rules plus durations, minus report headers and clock
 * times. Replace with a column-aware parser (and fixture tests) once a sample arrives.
 */
export function parseMeetReport(
  text: string,
  opts: Omit<ParseOptions, "detectDuration" | "report">,
): ParseResult {
  const result = parseFreeText(text, { ...opts, detectDuration: true, report: true });
  result.warnings.unshift(
    "We haven't seen a sample of this PDF format yet, so names and durations were read best-effort. Check the rows before committing.",
  );
  return result;
}

/** Pasted text that is really a Meet report (most lines carry a duration) deserves the report parser. */
export function looksLikeReport(text: string): boolean {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const withDuration = lines.filter((l) => findDuration(l) !== null).length;
  return withDuration >= 2 && withDuration / lines.length >= 0.5;
}

/** The report parser for pasted text: same rules, without the PDF caveat. */
export function parsePastedReport(
  text: string,
  opts: Omit<ParseOptions, "detectDuration" | "report">,
): ParseResult {
  const result = parseFreeText(text, { ...opts, detectDuration: true, report: true });
  result.warnings.unshift("This looks like a Meet attendance report, so durations were read too.");
  return result;
}

/* ---------- Past attendance CSV (docs/modules/02 §6) ---------- */

export type MigrationRow = CandidateRow & {
  meetTitle: string;
  meetDate: string; // YYYY-MM-DD
  meetType: string;
  status: "present" | "absent";
};
export type MigrationParseResult = { rows: MigrationRow[]; ignored: IgnoredLine[]; warnings: string[] };

/** Minimal RFC 4180 reader: quoted fields, escaped quotes, commas and newlines inside quotes. */
export function readCsv(text: string): { cells: string[]; line: number }[] {
  const out: { cells: string[]; line: number }[] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let line = 1;
  let rowLine = 1;
  const src = text.replace(/\r\n?/g, "\n");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else {
        if (ch === "\n") line++;
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (ch === ",") {
      cells.push(cell.trim());
      cell = "";
    } else if (ch === "\n") {
      cells.push(cell.trim());
      if (cells.some(Boolean)) out.push({ cells, line: rowLine });
      cells = [];
      cell = "";
      line++;
      rowLine = line;
    } else cell += ch;
  }
  cells.push(cell.trim());
  if (cells.some(Boolean)) out.push({ cells, line: rowLine });
  return out;
}

const PRESENT_WORDS = new Set(["present", "p", "yes", "y", "1", "attended", "true"]);
const ABSENT_WORDS = new Set(["absent", "a", "no", "n", "0", "missed", "false"]);

/** Accepts 2027-02-14, 14/02/2027, 14-02-2027 and 14 Feb 2027; returns YYYY-MM-DD or null. */
export function parseCsvDate(value: string): string | null {
  const v = value.trim();
  let y: number, m: number, d: number;
  let match = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)))
    [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = v.match(/^(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s+(\d{4})$/i))) {
    const idx = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(
      match[2]!.toLowerCase(),
    );
    if (idx < 0) return null;
    [d, m, y] = [Number(match[1]), idx + 1, Number(match[3])];
  } else return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * Columns: meet title, date, type, member email or roll no, status. A header row is optional.
 * Unknown meet types fall back to "other" with a warning, so a typo never blocks a whole import.
 */
export function parseAttendanceCsv(
  text: string,
  opts: { rollNoPattern: string; meetTypes: readonly string[] },
): MigrationParseResult {
  const rollRe = compileRollRe(opts.rollNoPattern);
  const rows: MigrationRow[] = [];
  const ignored: IgnoredLine[] = [];
  const unknownTypes = new Set<string>();
  const records = readCsv(text);
  records.forEach(({ cells, line }, idx) => {
    const raw = cells.join(", ");
    if (idx === 0 && /title|meet/i.test(cells[0] ?? "") && /date/i.test(cells[1] ?? "")) return;
    if (cells.length < 5)
      return ignored.push({
        line,
        raw,
        reason: "Needs 5 columns: title, date, type, email or roll no, status",
      });
    const [title, dateRaw, typeRaw, who, statusRaw] = cells as [string, string, string, string, string];
    if (!title) return ignored.push({ line, raw, reason: "Missing meet title" });
    const date = parseCsvDate(dateRaw);
    if (!date) return ignored.push({ line, raw, reason: "Couldn't read the date (use YYYY-MM-DD)" });
    const statusWord = statusRaw.toLowerCase();
    const status = PRESENT_WORDS.has(statusWord) ? "present" : ABSENT_WORDS.has(statusWord) ? "absent" : null;
    if (!status) return ignored.push({ line, raw, reason: "Status should be present or absent" });
    let type = typeRaw.trim().toLowerCase().replace(/\s+/g, "_");
    if (!opts.meetTypes.includes(type)) {
      if (type) unknownTypes.add(typeRaw.trim());
      type = "other";
    }
    const ids = extractIds(who, rollRe);
    const email = ids.emails[0] ?? null;
    const rollNo = ids.rolls[0] ?? null;
    const name = !email && !rollNo ? cleanName(who, { rollNoPattern: opts.rollNoPattern }) || null : null;
    if (!email && !rollNo && !name) return ignored.push({ line, raw, reason: "No email or roll number" });
    rows.push({
      key: `L${line}`,
      line,
      raw,
      name,
      email,
      rollNo,
      durationMinutes: null,
      meetTitle: title.trim(),
      meetDate: date,
      meetType: type,
      status,
    });
  });
  const warnings = unknownTypes.size
    ? [`Unknown meet types saved as "Other": ${[...unknownTypes].slice(0, 5).join(", ")}.`]
    : [];
  return { rows, ignored, warnings };
}
