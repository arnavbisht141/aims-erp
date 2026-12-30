import { mentionToken, splitMentions } from "./schema";

/**
 * Pure helpers behind the comment composer (no React, so they're unit-tested directly).
 * The member edits plain "@Name" text; the picked names map to member ids and become
 * `@[Name](id)` tokens on submit, which is all the server parses.
 */

/** What the member edits: "@Riya Malhotra" in plain text, plus which names are real mentions. */
export type Draft = { text: string; mentions: Record<string, string> };

export function draftFromBody(body: string): Draft {
  const mentions: Record<string, string> = {};
  const text = splitMentions(body)
    .map((s) => {
      if (s.kind === "text") return s.text;
      mentions[s.name] = s.memberId;
      return `@${s.name}`;
    })
    .join("");
  return { text, mentions };
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Turn the picked "@Name"s back into `@[Name](id)` tokens; the server parses only tokens. */
export function bodyFromDraft(d: Draft): string {
  const names = Object.keys(d.mentions).sort((a, b) => b.length - a.length);
  if (names.length === 0) return d.text;
  const re = new RegExp(`@(${names.map(escapeRe).join("|")})(?![\\p{L}\\p{N}])`, "gu");
  return d.text.replace(re, (_m, name: string) => {
    const id = d.mentions[name];
    return id ? mentionToken(name, id) : `@${name}`;
  });
}

/** The "@query" being typed right before the caret, if any. */
export function activeQuery(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf("@");
  if (at < 0) return null;
  if (at > 0 && !/\s/.test(before[at - 1] ?? "")) return null;
  const query = before.slice(at + 1);
  if (query.length > 30 || /[\n@]/.test(query) || /\s{2,}/.test(query)) return null;
  return { start: at, query };
}
