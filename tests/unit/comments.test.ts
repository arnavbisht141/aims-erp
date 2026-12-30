import { describe, expect, it } from "vitest";
import { activeQuery, bodyFromDraft, draftFromBody } from "@/features/comments/draft";
import {
  commentPlainText,
  MAX_MENTIONS,
  mentionToken,
  parseMentions,
  postCommentSchema,
  splitMentions,
} from "@/features/comments/schema";

const RIYA = "11111111-1111-4111-8111-111111111111";
const DEV = "22222222-2222-4222-8222-222222222222";
const uuid = (n: number) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;

describe("mention tokens", () => {
  it("parse unique member ids in order, ignoring look-alikes", () => {
    const body = `${mentionToken("Riya Malhotra", RIYA)} and ${mentionToken("Dev Khanna", DEV)}, again ${mentionToken("Riya", RIYA)}. Not a mention: @[Fake](not-a-uuid) or riya@example.com`;
    expect(parseMentions(body)).toEqual([RIYA, DEV]);
  });

  it("cap how many people one comment can ping", () => {
    const body = Array.from({ length: MAX_MENTIONS + 5 }, (_, i) => mentionToken(`P${i}`, uuid(i))).join(" ");
    expect(parseMentions(body)).toHaveLength(MAX_MENTIONS);
  });

  it("strip brackets from names so a token can't be broken", () => {
    expect(mentionToken("Riya [admin]", RIYA)).toBe(`@[Riya admin](${RIYA})`);
  });

  it("split into text and mention segments, and flatten to plain text for notifications", () => {
    const body = `Hey ${mentionToken("Riya Malhotra", RIYA)}, can you check?`;
    expect(splitMentions(body)).toEqual([
      { kind: "text", text: "Hey " },
      { kind: "mention", name: "Riya Malhotra", memberId: RIYA },
      { kind: "text", text: ", can you check?" },
    ]);
    expect(commentPlainText(body)).toBe("Hey @Riya Malhotra, can you check?");
  });
});

describe("composer drafts", () => {
  it("round-trip between stored bodies and what the member edits", () => {
    const body = `Ping ${mentionToken("Riya Malhotra", RIYA)} and ${mentionToken("Dev Khanna", DEV)} please`;
    const draft = draftFromBody(body);
    expect(draft).toEqual({
      text: "Ping @Riya Malhotra and @Dev Khanna please",
      mentions: { "Riya Malhotra": RIYA, "Dev Khanna": DEV },
    });
    expect(bodyFromDraft(draft)).toBe(body);
  });

  it("only tokenises names that were picked, and prefers the longest match", () => {
    const draft = { text: "@Dev and @Dev Khanna and @Devika", mentions: { Dev: uuid(1), "Dev Khanna": DEV } };
    expect(bodyFromDraft(draft)).toBe(
      `${mentionToken("Dev", uuid(1))} and ${mentionToken("Dev Khanna", DEV)} and @Devika`,
    );
  });

  it("drops a mention whose name was edited away", () => {
    expect(bodyFromDraft({ text: "@Riy can you check", mentions: { "Riya Malhotra": RIYA } })).toBe(
      "@Riy can you check",
    );
  });

  it("finds the @query being typed", () => {
    expect(activeQuery("Hi @Ri", 6)).toEqual({ start: 3, query: "Ri" });
    expect(activeQuery("@", 1)).toEqual({ start: 0, query: "" });
    expect(activeQuery("mail me at riya@example", 23)).toBeNull();
    expect(activeQuery("Hi @Riya\nnext line", 18)).toBeNull();
  });
});

describe("comment validation", () => {
  const base = { parentType: "task" as const, parentId: RIYA };
  it("rejects empty and whitespace-only comments with friendly copy", () => {
    for (const body of ["", "   ", "\n\t "]) {
      const r = postCommentSchema.safeParse({ ...base, body });
      expect(r.success ? null : r.error.issues[0]?.message).toBe("Write a comment before posting.");
    }
  });
  it("trims what it keeps and caps length", () => {
    const ok = postCommentSchema.safeParse({ ...base, body: "  Looks good  " });
    expect(ok.success && ok.data.body).toBe("Looks good");
    const long = postCommentSchema.safeParse({ ...base, body: "x".repeat(2001) });
    expect(long.success).toBe(false);
  });
});
