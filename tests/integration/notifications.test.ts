import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  markAllNotificationsRead,
  markBadgesCelebrated,
  markNotificationRead,
} from "@/server/actions/notifications";
import { getUncelebratedBadges, listNotifications, unreadCount } from "@/server/data/notifications";
import { db } from "@/server/db";
import { memberBadges, notifications } from "@/server/db/schema";
import { awardBadge } from "@/server/services/badges";
import { createTestDb } from "../helpers/db";
import { createCast, viewerFor, type Cast } from "../helpers/factories";
import { actAs } from "../helpers/state";

let t: Awaited<ReturnType<typeof createTestDb>>;
let cast: Cast;

beforeAll(async () => {
  t = await createTestDb();
  cast = await createCast();
});
afterAll(() => t.close());

describe("notification inbox", () => {
  it("lists only the viewer's own notifications, newest first, with the actor", async () => {
    await db.insert(notifications).values([
      {
        recipientId: cast.firstYear.id,
        type: "task.assigned",
        title: "Older",
        createdAt: new Date("2026-12-28T10:00:00Z"),
      },
      {
        recipientId: cast.firstYear.id,
        type: "collab.interest",
        title: "Newer",
        actorId: cast.core.id,
        createdAt: new Date("2026-12-29T10:00:00Z"),
      },
      { recipientId: cast.core.id, type: "task.assigned", title: "Not yours" },
    ]);
    const list = await listNotifications(await viewerFor(cast.firstYear.id));
    expect(list.map((n) => n.title)).toEqual(["Newer", "Older"]);
    expect(list[0]).toMatchObject({ category: "collab", actor: { id: cast.core.id, name: "Dev Khanna" } });
    expect(list[1]?.actor).toBeNull();
  });

  it("marking read only ever touches your own rows", async () => {
    const [theirs] = await db.select().from(notifications).where(eq(notifications.recipientId, cast.core.id));
    actAs(await viewerFor(cast.firstYear.id));
    expect((await markNotificationRead({ id: theirs!.id })).ok).toBe(true);
    const [after] = await db.select().from(notifications).where(eq(notifications.id, theirs!.id));
    expect(after?.readAt).toBeNull();

    const v = await viewerFor(cast.firstYear.id);
    const [first] = await listNotifications(v);
    await markNotificationRead({ id: first!.id });
    expect(await unreadCount(v)).toBe(1);
    expect(await markAllNotificationsRead({})).toMatchObject({ ok: true, data: { count: 1 } });
    expect(await unreadCount(v)).toBe(0);
    expect(await unreadCount(await viewerFor(cast.core.id))).toBe(1);
  });
});

describe("badge celebrations", () => {
  it("returns new badges once, until Home marks them celebrated", async () => {
    await awardBadge(db, { memberId: cast.firstYear2.id, badgeKey: "first_steps" });
    await awardBadge(db, { memberId: cast.firstYear2.id, badgeKey: "showed_up", level: 5 });
    await awardBadge(db, { memberId: cast.core.id, badgeKey: "volunteer" });
    const v = await viewerFor(cast.firstYear2.id);
    expect((await getUncelebratedBadges(v)).map((b) => [b.key, b.level])).toEqual([
      ["first_steps", 0],
      ["showed_up", 5],
    ]);
    actAs(v);
    expect(await markBadgesCelebrated({})).toMatchObject({ ok: true, data: { count: 2 } });
    expect(await getUncelebratedBadges(v)).toEqual([]);
    // Someone else's stay uncelebrated.
    const [core] = await db.select().from(memberBadges).where(eq(memberBadges.memberId, cast.core.id));
    expect(core?.celebratedAt).toBeNull();
  });
});
