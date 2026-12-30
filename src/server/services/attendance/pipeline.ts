import { durationVerdict, type DraftRow, type ImportDraft } from "./draft";
import { matchRow, type Roster } from "./match";
import type { MigrationParseResult, ParseResult } from "./parse";

/** Parse result + roster → a fresh draft ready for review. Pure. */
export function buildDraft(
  parsed: ParseResult,
  roster: Roster,
  opts: { parser: "freeText" | "meetReport"; thresholdMinutes: number | null },
): ImportDraft {
  const rows: DraftRow[] = parsed.rows.map((row) => {
    const { match, candidates } = matchRow(row, roster);
    return {
      ...row,
      match,
      candidates,
      verdict: durationVerdict(row.durationMinutes, opts.thresholdMinutes),
      decision: null,
      statusOverride: null,
    };
  });
  return {
    version: 1,
    parser: opts.parser,
    thresholdMinutes: opts.thresholdMinutes,
    rows,
    ignored: parsed.ignored,
    warnings: parsed.warnings,
    overwrite: [],
  };
}

export function buildMigrationDraft(parsed: MigrationParseResult, roster: Roster): ImportDraft {
  const rows: DraftRow[] = parsed.rows.map(({ meetTitle, meetDate, meetType, status, ...row }) => {
    const { match, candidates } = matchRow(row, roster);
    return {
      ...row,
      match,
      candidates,
      verdict: null,
      decision: null,
      statusOverride: null,
      csv: { meetTitle, meetDate, meetType, status },
    };
  });
  return {
    version: 1,
    parser: "csv",
    thresholdMinutes: null,
    rows,
    ignored: parsed.ignored,
    warnings: parsed.warnings,
    overwrite: [],
  };
}
