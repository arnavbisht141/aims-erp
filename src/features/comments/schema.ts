import { z } from "zod";

/** Client-safe comment schemas and the @mention token format (docs/modules/06). */
export const COMMENT_PARENT_TYPES = [
  "resource",
  "task",
  "poll",
  "project",
  "project_update",
  "opportunity",
  "meet",
  "announcement",
] as const;
export type CommentParentType = (typeof COMMENT_PARENT_TYPES)[number];

export const COMMENT_MAX = 2000;
export const MAX_MENTIONS = 10;

const commentBody = z
  .string()
  .trim()
  .min(1, "Write a comment before posting.")
  .max(COMMENT_MAX, `Keep it under ${COMMENT_MAX} characters.`);

export const postCommentSchema = z.object({
  parentType: z.enum(COMMENT_PARENT_TYPES),
  parentId: z.uuid(),
  body: commentBody,
});
export const editCommentSchema = z.object({ commentId: z.uuid(), body: commentBody });
export const deleteCommentSchema = z.object({ commentId: z.uuid() });

/**
 * A mention is stored in the body as `@[Name](member-uuid)`: the picker inserts it, the server parses
 * it (so the actor can't spoof a mention list), and the thread renders it as "@Name".
 */
const MENTION_SOURCE = String.raw`@\[([^\]\n]{1,80})\]\(([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\)`;

export function mentionToken(name: string, memberId: string): string {
  return `@[${name.replace(/[[\]\n]/g, "").trim()}](${memberId})`;
}

/** Unique mentioned member ids, in order of appearance, capped. */
export function parseMentions(body: string): string[] {
  const ids: string[] = [];
  for (const m of body.matchAll(new RegExp(MENTION_SOURCE, "gi"))) {
    const id = m[2]?.toLowerCase();
    if (id && !ids.includes(id)) ids.push(id);
    if (ids.length >= MAX_MENTIONS) break;
  }
  return ids;
}

export type CommentSegment =
  { kind: "text"; text: string } | { kind: "mention"; name: string; memberId: string };

export function splitMentions(body: string): CommentSegment[] {
  const out: CommentSegment[] = [];
  let last = 0;
  for (const m of body.matchAll(new RegExp(MENTION_SOURCE, "gi"))) {
    const start = m.index ?? 0;
    if (start > last) out.push({ kind: "text", text: body.slice(last, start) });
    out.push({ kind: "mention", name: m[1] ?? "", memberId: (m[2] ?? "").toLowerCase() });
    last = start + m[0].length;
  }
  if (last < body.length) out.push({ kind: "text", text: body.slice(last) });
  return out;
}

/** "@Riya can you check this?" — tokens flattened for notification bodies and previews. */
export function commentPlainText(body: string): string {
  return splitMentions(body)
    .map((s) => (s.kind === "text" ? s.text : `@${s.name}`))
    .join("");
}
