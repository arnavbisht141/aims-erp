import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  deleteAnnouncement,
  markAnnouncementsSeen,
  postAnnouncement,
  toggleReaction,
  updateAnnouncement,
} from "@/server/actions/announcements";
import { postComment } from "@/server/actions/comments";
import type { Viewer } from "@/server/authz/access";
import {
  canViewAnnouncementById,
  getAnnouncement,
  getAnnouncementForEdit,
  getHomeAnnouncements,
  listAnnouncements,
} from "@/server/data/announcements";
import { db } from "@/server/db";
import { announcements, auditLog, notifications, REACTION_EMOJI } from "@/server/db/schema";
import { sendEmail } from "@/server/services/email";
import { createTestDb } from "../helpers/db";
import { createCast, grantRole, viewerFor, type Cast } from "../helpers/factories";
import { actAs } from "../helpers/state";

vi.mock("@/server/services/email", () => ({ sendEmail: vi.fn(async () => "sent") }));
const sendMock = vi.mocked(sendEmail);

let t: Awaited<ReturnType<typeof createTestDb>>;
let cast: Cast;

beforeAll(async () => {
  t = await createTestDb();
  cast = await createCast();
});
afterAll(() => t.close());
beforeEach(() => sendMock.mockClear());

type PostInput = Parameters<typeof postAnnouncement>[0];

async function post(by: { id: string }, input: Partial<PostInput> = {}) {
  actAs(await viewerFor(by.id));
  const res = await postAnnouncement({
    title: `Update ${Math.random().toString(36).slice(2, 7)}`,
    bodyMd: "Body",
    ...input,
  });
  if (!res.ok) throw new Error(res.error.message);
  return res.data.id;
}

const as = (m: { id: string }) => viewerFor(m.id);

describe("posting", () => {
  it("needs announcement.post: council and announcers yes, co-heads and 1st years no", async () => {
    for (const m of [cast.firstYear, cast.core]) {
      actAs(await as(m));
      const res = await postAnnouncement({ title: "Hi", bodyMd: "" });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe("forbidden");
    }
    await grantRole(cast.firstYear2.id, "announcer");
    const id = await post(cast.firstYear2);
    expect(await getAnnouncement(await as(cast.firstYear2), id)).not.toBeNull();
  });

  it("wants a button label and a link together, or neither", async () => {
    actAs(await as(cast.council));
    const res = await postAnnouncement({ title: "Register", ctaLabel: "Register" });
    expect(res.ok).toBe(false);
    if (!res.ok)
      expect(res.error.fieldErrors?.ctaUrl).toEqual([
        "Add both a button label and a link, or leave both empty.",
      ]);
    const ok = await postAnnouncement({
      title: "Register",
      ctaLabel: "Register",
      ctaUrl: "https://example.com/r",
    });
    expect(ok.ok).toBe(true);
  });
});

describe("audience filtering (docs/03 §5)", () => {
  let ids: Record<"all" | "core" | "years1" | "honorable", string>;
  beforeAll(async () => {
    ids = {
      all: await post(cast.council, { audience: { kind: "all" } }),
      core: await post(cast.council, { audience: { kind: "tiers", tiers: ["core"] } }),
      years1: await post(cast.council, { audience: { kind: "years", years: [1] } }),
      honorable: await post(cast.council, { audience: { kind: "tiers", tiers: ["honorable"] } }),
    };
  });

  const expected: [keyof Cast, (keyof typeof ids)[]][] = [
    ["firstYear", ["all", "years1"]],
    ["core", ["all", "core"]],
    ["council", ["all", "core", "years1", "honorable"]],
    ["honorable", ["all", "core", "years1", "honorable"]],
    ["alumni", ["all", "core", "years1", "honorable"]],
    ["techAdmin", ["all", "core", "years1", "honorable"]],
  ];

  it.each(expected)("%s sees exactly the posts meant for them", async (who, visible) => {
    const v = await as(cast[who]);
    const feed = (await listAnnouncements(v)).map((a) => a.id);
    for (const [k, id] of Object.entries(ids) as [keyof typeof ids, string][]) {
      const should = visible.includes(k);
      expect(feed.includes(id), `${who} / ${k} in feed`).toBe(should);
      // The SQL filter (feed) and the JS predicate (detail, comments) must agree.
      expect(await canViewAnnouncementById(v, id), `${who} / ${k} by id`).toBe(should);
      expect((await getAnnouncement(v, id)) !== null, `${who} / ${k} detail`).toBe(should);
    }
  });

  it("the poster always sees their own post, even outside its audience", async () => {
    // firstYear2 became an announcer in the first test.
    const id = await post(cast.firstYear2, { audience: { kind: "tiers", tiers: ["council"] } });
    expect((await listAnnouncements(await as(cast.firstYear2))).some((a) => a.id === id)).toBe(true);
    expect((await listAnnouncements(await as(cast.firstYear))).some((a) => a.id === id)).toBe(false);
  });

  it("comments follow the post's visibility", async () => {
    actAs(await as(cast.core));
    const res = await postComment({ parentType: "announcement", parentId: ids.years1, body: "Sneaky" });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe("not_found");
    actAs(await as(cast.firstYear));
    expect(
      (await postComment({ parentType: "announcement", parentId: ids.years1, body: "Thanks!" })).ok,
    ).toBe(true);
  });
});

describe("important posts", () => {
  it("notify and email the audience right away (alumni included for 'everyone'), never the poster", async () => {
    const id = await post(cast.council, { important: true, audience: { kind: "all" } });
    const rows = await db
      .select({ recipientId: notifications.recipientId })
      .from(notifications)
      .where(and(eq(notifications.type, "announcement.important"), eq(notifications.entityId, id)));
    const recipients = rows.map((r) => r.recipientId);
    expect(recipients).toEqual(
      expect.arrayContaining([cast.firstYear.id, cast.core.id, cast.honorable.id, cast.alumni.id]),
    );
    expect(recipients).not.toContain(cast.council.id);
    expect(sendMock).toHaveBeenCalledTimes(recipients.length);
  });

  it("only reach a tier audience, and turning 'important' on later notifies once", async () => {
    const id = await post(cast.council, { audience: { kind: "tiers", tiers: ["core"] } });
    expect(sendMock).not.toHaveBeenCalled();
    actAs(await as(cast.council));
    const edit = (important: boolean) =>
      updateAnnouncement({
        announcementId: id,
        title: "Co-head sync moved",
        bodyMd: "Monday",
        audience: { kind: "tiers", tiers: ["core"] },
        important,
      });
    expect((await edit(true)).ok).toBe(true);
    expect((await edit(true)).ok).toBe(true);
    const rows = await db
      .select({ recipientId: notifications.recipientId })
      .from(notifications)
      .where(and(eq(notifications.type, "announcement.important"), eq(notifications.entityId, id)));
    const recipients = rows.map((r) => r.recipientId).sort();
    expect(recipients).toEqual([cast.core.id, cast.techAdmin.id].sort());
  });
});

describe("reactions", () => {
  it("one per person per emoji, tapping again takes it back, counts are visible", async () => {
    const id = await post(cast.council);
    actAs(await as(cast.firstYear));
    expect(await toggleReaction({ announcementId: id, emoji: "🔥" })).toEqual({
      ok: true,
      data: { reacted: true },
    });
    actAs(await as(cast.core));
    await toggleReaction({ announcementId: id, emoji: "🔥" });
    await toggleReaction({ announcementId: id, emoji: "🎉" });

    const mine = await getAnnouncement(await as(cast.firstYear), id);
    expect(mine?.reactions.map((r) => r.emoji)).toEqual([...REACTION_EMOJI]);
    expect(mine?.reactions.find((r) => r.emoji === "🔥")).toEqual({ emoji: "🔥", count: 2, mine: true });
    expect(mine?.reactions.find((r) => r.emoji === "🎉")).toEqual({ emoji: "🎉", count: 1, mine: false });

    actAs(await as(cast.firstYear));
    expect(await toggleReaction({ announcementId: id, emoji: "🔥" })).toEqual({
      ok: true,
      data: { reacted: false },
    });
    expect(
      (await getAnnouncement(await as(cast.firstYear), id))?.reactions.find((r) => r.emoji === "🔥"),
    ).toEqual({ emoji: "🔥", count: 1, mine: false });
  });

  it("rejects emoji outside the fixed set and posts the viewer can't see", async () => {
    const hidden = await post(cast.council, { audience: { kind: "tiers", tiers: ["council"] } });
    actAs(await as(cast.firstYear));
    const bad = await toggleReaction({ announcementId: hidden, emoji: "💀" as "🔥" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.code).toBe("validation");
    const unseen = await toggleReaction({ announcementId: hidden, emoji: "🔥" });
    expect(unseen.ok).toBe(false);
    if (!unseen.ok) expect(unseen.error.code).toBe("not_found");
  });
});

describe("the 'new' dot", () => {
  it("shows until seen, never on your own posts, and seeing a hidden post records nothing", async () => {
    const id = await post(cast.council);
    const hidden = await post(cast.council, { audience: { kind: "tiers", tiers: ["council"] } });
    expect((await getAnnouncement(await as(cast.firstYear), id))?.unread).toBe(true);
    expect((await getAnnouncement(await as(cast.council), id))?.unread).toBe(false);

    actAs(await as(cast.firstYear));
    const res = await markAnnouncementsSeen({ ids: [id, hidden] });
    expect(res).toEqual({ ok: true, data: { count: 1 } });
    expect((await getAnnouncement(await as(cast.firstYear), id))?.unread).toBe(false);
    expect((await getAnnouncement(await as(cast.core), id))?.unread).toBe(true);
  });
});

describe("editing and deleting", () => {
  it("the poster or an announcer can; others can't; removing someone else's post is audited", async () => {
    await grantRole(cast.honorable.id, "announcer");
    const id = await post(cast.council, { title: "Original" });

    const coreView = await getAnnouncementForEdit(await as(cast.core), id);
    expect(coreView?.canEdit).toBe(false);
    actAs(await as(cast.core));
    const denied = await updateAnnouncement({ announcementId: id, title: "Hacked" });
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.error.code).toBe("forbidden");
    expect((await deleteAnnouncement({ announcementId: id })).ok).toBe(false);

    actAs(await as(cast.honorable));
    expect((await updateAnnouncement({ announcementId: id, title: "Edited by an announcer" })).ok).toBe(true);
    expect((await deleteAnnouncement({ announcementId: id })).ok).toBe(true);
    expect(await db.select().from(announcements).where(eq(announcements.id, id))).toHaveLength(0);
    const [entry] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "announcement.delete"), eq(auditLog.entityId, id)));
    expect(entry?.actorMemberId).toBe(cast.honorable.id);
  });
});

describe("wins and Home", () => {
  it("wins can be listed on their own", async () => {
    const win = await post(cast.council, { kind: "win", title: "Shipped!" });
    const wins = await listAnnouncements(await as(cast.firstYear), { kind: "win" });
    expect(wins.map((a) => a.id)).toContain(win);
    expect(wins.every((a) => a.kind === "win")).toBe(true);
  });

  it("Home shows pinned first, then newest, with a plain-text preview", async () => {
    const older = await post(cast.council, {
      title: "Older pinned",
      pinned: true,
      bodyMd: "**Bold** and `code`\n- one\n- two",
    });
    const newest = await post(cast.council, { title: "Newest" });
    const v: Viewer = await as(cast.firstYear);
    const home = await getHomeAnnouncements(v, 50);
    const pinnedIdx = home.findIndex((a) => a.id === older);
    const newestIdx = home.findIndex((a) => a.id === newest);
    expect(pinnedIdx).toBeGreaterThanOrEqual(0);
    expect(pinnedIdx).toBeLessThan(newestIdx);
    expect(home.slice(0, pinnedIdx).every((a) => a.pinned)).toBe(true);
    expect(home[pinnedIdx]).toMatchObject({
      pinned: true,
      bodyPreview: "Bold and code one two",
      unread: true,
      authorName: "Ananya Iyer",
      kind: "normal",
    });
  });
});
