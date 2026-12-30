import { jaroWinkler } from "./jaro-winkler";
import { nameFromEmail, normaliseEmail, normaliseName, normaliseRoll, sortedTokens } from "./normalise";
import type { CandidateRow } from "./parse";

/**
 * Step 3 of the import pipeline (docs/modules/02 §3.2): candidate row → member, in order, stopping
 * at the first confident match: email → roll number → learned alias → exact name → fuzzy name.
 * Pure: the caller loads the roster once per import (~200 people) and matches in memory.
 */

export type MatchMethod = "email" | "roll" | "alias" | "name" | "fuzzy";
export type RowMatch = { memberId: string; method: MatchMethod; score: number };
export type MatchCandidate = { memberId: string; score: number };

export type RosterMember = {
  id: string;
  name: string;
  rollNo: string | null;
  emails: readonly string[];
  /** Already normalised (member_aliases.alias). */
  aliases: readonly string[];
  inAudience: boolean;
};

type Entry = RosterMember & { norm: string; sorted: string; tokens: Set<string> };

export type Roster = {
  entries: Entry[];
  byEmail: Map<string, string>;
  byRoll: Map<string, string>;
  byAlias: Map<string, string>;
  byName: Map<string, string[]>;
};

/** A fuzzy match is automatic only when it is strong and clearly ahead of the runner-up. */
export const FUZZY_AUTO = 0.85;
export const FUZZY_GAP = 0.1;
// Below ~0.7 Jaro–Winkler is mostly shared letters ("Rohan" vs "Priya Nambiar" is 0.61): noise, not a suggestion.
const CANDIDATE_FLOOR = 0.7;

export function buildRoster(members: readonly RosterMember[]): Roster {
  const roster: Roster = {
    entries: [],
    byEmail: new Map(),
    byRoll: new Map(),
    byAlias: new Map(),
    byName: new Map(),
  };
  for (const m of members) {
    const norm = normaliseName(m.name);
    const entry: Entry = {
      ...m,
      norm,
      sorted: sortedTokens(norm),
      tokens: new Set(norm.split(" ").filter(Boolean)),
    };
    roster.entries.push(entry);
    for (const e of m.emails) roster.byEmail.set(normaliseEmail(e), m.id);
    if (m.rollNo) roster.byRoll.set(normaliseRoll(m.rollNo), m.id);
    for (const a of m.aliases) roster.byAlias.set(a, m.id);
    for (const key of new Set([norm, entry.sorted]))
      roster.byName.set(key, [...(roster.byName.get(key) ?? []), m.id]);
  }
  return roster;
}

function similarity(norm: string, sorted: string, tokens: string[], e: Entry): number {
  let s = Math.max(jaroWinkler(norm, e.norm), jaroWinkler(sorted, e.sorted));
  for (const a of e.aliases) s = Math.max(s, jaroWinkler(norm, a));
  // "Arjun Kumar Nair" vs "Arjun Nair": every word of the shorter name appears in the longer one.
  if (tokens.length >= 2 && e.tokens.size >= 2) {
    const [small, big] =
      tokens.length <= e.tokens.size ? [tokens, e.tokens] : [[...e.tokens], new Set(tokens)];
    if (small.every((t) => big.has(t))) s = Math.max(s, 0.92);
  }
  return s;
}

function confident(scored: { id: string; score: number }[]): string | null {
  const [top, second] = scored;
  if (!top || top.score < FUZZY_AUTO) return null;
  return top.score - (second?.score ?? 0) >= FUZZY_GAP ? top.id : null;
}

export function matchRow(
  row: Pick<CandidateRow, "name" | "email" | "rollNo">,
  roster: Roster,
): { match: RowMatch | null; candidates: MatchCandidate[] } {
  if (row.email) {
    const id = roster.byEmail.get(normaliseEmail(row.email));
    if (id) return { match: { memberId: id, method: "email", score: 1 }, candidates: [] };
  }
  if (row.rollNo) {
    const id = roster.byRoll.get(normaliseRoll(row.rollNo));
    if (id) return { match: { memberId: id, method: "roll", score: 1 }, candidates: [] };
  }

  const typed = row.name ? normaliseName(row.name) : "";
  const hint = typed || (row.email ? nameFromEmail(row.email) : null) || "";
  if (!hint) return { match: null, candidates: [] };
  const sorted = sortedTokens(hint);

  if (typed) {
    const alias = roster.byAlias.get(typed);
    if (alias) return { match: { memberId: alias, method: "alias", score: 1 }, candidates: [] };
    const exact = [...new Set([...(roster.byName.get(typed) ?? []), ...(roster.byName.get(sorted) ?? [])])];
    if (exact.length === 1)
      return { match: { memberId: exact[0]!, method: "name", score: 1 }, candidates: [] };
    if (exact.length > 1) {
      // Two people share the name: the expected audience breaks the tie, otherwise a human picks.
      const inAudience = exact.filter((id) => roster.entries.find((e) => e.id === id)?.inAudience);
      if (inAudience.length === 1)
        return { match: { memberId: inAudience[0]!, method: "name", score: 1 }, candidates: [] };
      return { match: null, candidates: exact.slice(0, 3).map((memberId) => ({ memberId, score: 1 })) };
    }
  }

  const tokens = hint.split(" ").filter(Boolean);
  const scored = roster.entries
    .map((e) => ({ id: e.id, score: similarity(hint, sorted, tokens, e), inAudience: e.inAudience }))
    .sort((a, b) => b.score - a.score || Number(b.inAudience) - Number(a.inAudience));
  // The expected audience first; but never prefer it over someone outside it who scores higher.
  let winner = confident(scored.filter((s) => s.inAudience));
  if (winner && scored[0] && scored[0].id !== winner && !scored[0].inAudience) winner = null;
  winner ??= confident(scored);
  if (winner) {
    const score = scored.find((s) => s.id === winner)!.score;
    return {
      match: { memberId: winner, method: "fuzzy", score: Math.round(score * 100) / 100 },
      candidates: [],
    };
  }
  return {
    match: null,
    candidates: scored
      .filter((s) => s.score >= CANDIDATE_FLOOR)
      .slice(0, 3)
      .map((s) => ({ memberId: s.id, score: Math.round(s.score * 100) / 100 })),
  };
}
