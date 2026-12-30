import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mentionToken } from "@/features/comments/schema";
import { deleteComment, editComment, postComment } from "@/server/actions/comments";
import { createTask } from "@/server/actions/tasks";
import { listComments } from "@/server/data/comments";
import { db } from "@/server/db";
import { auditLog, comments, meets, mentions, notifications, resources } from "@/server/db/schema";
import { createTestDb } from "../helpers/db";
import { createCast, viewerFor, type Cast } from "../helpers/factories";
import { actAs } from "../helpers/state";

let t: Awaited<ReturnType<typeof createTestDb>>;
let cast: Cast;
let taskId: string;

beforeAll(async () => {
  t = await createTestDb();
  cast = await createCast();
  actAs(await viewerFor(cast.core.id));
  const res = await createTask({ title: "Draft the sponsor email", assigneeId: cast.council.id });
  if (!res.ok) throw new Error(res.error.message);
  taskId = res.data.id;
});
afterAll(() => t.close());

async function postAs(who: { id: string }, input: Parameters<typeof postComment>[0]) {
  actAs(await viewerFor(who.id));
  return postComment(input);
}

describe("comments follow their parent's visibility (docs/modules/06)", () => {
  it("a comment on someone else's task is invisible to a 1st year", async () => {
    expect(
      (
        await postAs(cast.council, {
          parentType: "task",
          parentId: taskId,
          body: "On it, will share by Friday.",
        })
      ).ok,
    ).toBe(true);
    expect((await listComments(await viewerFor(cast.core.id), "task", taskId))?.comments).toHaveLength(1);
    expect(await listComments(await viewerFor(cast.firstYear.id), "task", taskId)).toBeNull();
  });

  it("a 1st year can't post on a task they can't see", async () => {
    const res = await postAs(cast.firstYear, { parentType: "task", parentId: taskId, body: "hi" });
    expect(!res.ok && res.error.code).toBe("not_found");
  });

  it("can't comment on a pending resource you can't see; the submitter and reviewers can", async () => {
    const [r] = await db
      .insert(resources)
      .values({
        title: "Attention is all you need",
        url: "https://arxiv.org/abs/1706.03762",
        type: "paper",
        topic: "Deep Learning",
        reviewStatus: "pending_review",
        submittedBy: cast.core.id,
      })
      .returning();
    const outsider = await postAs(cast.firstYear, {
      parentType: "resource",
      parentId: r!.id,
      body: "Great paper",
    });
    expect(!outsider.ok && outsider.error.code).toBe("not_found");
    expect((await postAs(cast.core, { parentType: "resource", parentId: r!.id, body: "Classic." })).ok).toBe(
      true,
    );
    expect((await listComments(await viewerFor(cast.council.id), "resource", r!.id))?.comments).toHaveLength(
      1,
    ); // resource.review
    expect(await listComments(await viewerFor(cast.firstYear.id), "resource", r!.id)).toBeNull();
  });

  it("a council-only meet's thread is hidden from 1st years", async () => {
    const [m] = await db
      .insert(meets)
      .values({
        title: "Council sync",
        type: "council",
        mode: "online",
        startsAt: new Date(),
        endsAt: new Date(),
        audience: { kind: "tiers", tiers: ["council"] },
      })
      .returning();
    expect(
      (await postAs(cast.council, { parentType: "meet", parentId: m!.id, body: "Agenda in the doc." })).ok,
    ).toBe(true);
    expect(await listComments(await viewerFor(cast.firstYear.id), "meet", m!.id)).toBeNull();
    expect((await postAs(cast.firstYear, { parentType: "meet", parentId: m!.id, body: "?" })).ok).toBe(false);
  });

  it("unknown parents are not found", async () => {
    const res = await postAs(cast.council, {
      parentType: "poll",
      parentId: "6f1c9a52-6c8e-4a5b-9a39-1f6f5f0e8b11",
      body: "x",
    });
    expect(!res.ok && res.error.code).toBe("not_found");
  });
});

describe("writing comments", () => {
  it("rejects empty or whitespace-only comments", async () => {
    const res = await postAs(cast.council, { parentType: "task", parentId: taskId, body: "   \n " });
    expect(!res.ok && res.error.fieldErrors?.body).toEqual(["Write a comment before posting."]);
  });

  it("authors edit their own (shown as edited); nobody else can", async () => {
    const res = await postAs(cast.core, { parentType: "task", parentId: taskId, body: "Use the template." });
    if (!res.ok) throw new Error(res.error.message);
    actAs(await viewerFor(cast.council.id));
    const denied = await editComment({ commentId: res.data.id, body: "hijack" });
    expect(!denied.ok && denied.error.code).toBe("forbidden");
    actAs(await viewerFor(cast.core.id));
    expect((await editComment({ commentId: res.data.id, body: "Use the 2027 template." })).ok).toBe(true);
    const thread = await listComments(await viewerFor(cast.core.id), "task", taskId);
    const c = thread?.comments.find((x) => x.id === res.data.id);
    expect(c?.body).toBe("Use the 2027 template.");
    expect(c?.editedAt).not.toBeNull();
    expect(c?.canEdit).toBe(true);
  });

  it("comment.moderate deletes anyone's comment, and that deletion is audited", async () => {
    const res = await postAs(cast.core, { parentType: "task", parentId: taskId, body: "Off-topic rant" });
    if (!res.ok) throw new Error(res.error.message);
    const view = await listComments(await viewerFor(cast.council.id), "task", taskId);
    expect(view?.comments.find((x) => x.id === res.data.id)?.canDelete).toBe(true);
    actAs(await viewerFor(cast.council.id));
    expect((await deleteComment({ commentId: res.data.id })).ok).toBe(true);
    const [audit] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "comment.moderate_delete"), eq(auditLog.entityId, res.data.id)));
    expect(audit?.actorMemberId).toBe(cast.council.id);
    expect(
      (await listComments(await viewerFor(cast.core.id), "task", taskId))?.comments.map((x) => x.id),
    ).not.toContain(res.data.id);
  });

  it("deleting your own comment isn't moderation (no audit); others without comment.moderate can't delete", async () => {
    const res = await postAs(cast.council, { parentType: "task", parentId: taskId, body: "Typo" });
    if (!res.ok) throw new Error(res.error.message);
    actAs(await viewerFor(cast.core.id));
    const denied = await deleteComment({ commentId: res.data.id });
    expect(!denied.ok && denied.error.code).toBe("forbidden");
    actAs(await viewerFor(cast.council.id));
    expect((await deleteComment({ commentId: res.data.id })).ok).toBe(true);
    const rows = await db.select().from(auditLog).where(eq(auditLog.entityId, res.data.id));
    expect(rows).toHaveLength(0);
    const [row] = await db.select().from(comments).where(eq(comments.id, res.data.id));
    expect(row?.deletedBy).toBe(cast.council.id);
  });
});

describe("@mentions", () => {
  it("notifies a mentioned member who can see the thread, and skips one who can't", async () => {
    const body = `${mentionToken("Riya Malhotra", cast.honorable.id)} and ${mentionToken("Arjun Nair", cast.firstYear.id)} thoughts?`;
    const res = await postAs(cast.core, { parentType: "task", parentId: taskId, body });
    if (!res.ok) throw new Error(res.error.message);
    expect(res.data.skippedMentions).toEqual(["Arjun"]);
    const rows = await db.select().from(mentions).where(eq(mentions.commentId, res.data.id));
    expect(rows).toHaveLength(2);
    const notes = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.type, "comment.mention"), eq(notifications.entityId, taskId)));
    expect(notes.map((n) => n.recipientId)).toEqual([cast.honorable.id]);
    expect(notes[0]?.body).toBe("@Riya Malhotra and @Arjun Nair thoughts?");
    expect(notes[0]?.link).toBe(`/tasks/${taskId}`);
  });

  it("an edit only notifies people newly mentioned", async () => {
    const res = await postAs(cast.core, {
      parentType: "task",
      parentId: taskId,
      body: `${mentionToken("Ananya", cast.council.id)} ping`,
    });
    if (!res.ok) throw new Error(res.error.message);
    actAs(await viewerFor(cast.core.id));
    await editComment({
      commentId: res.data.id,
      body: `${mentionToken("Ananya", cast.council.id)} ${mentionToken("Riya", cast.honorable.id)} ping`,
    });
    const toCouncil = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.type, "comment.mention"), eq(notifications.recipientId, cast.council.id)));
    expect(toCouncil).toHaveLength(1);
  });
});
