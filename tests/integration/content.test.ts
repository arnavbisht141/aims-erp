import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createContentItem,
  deleteContentItem,
  updateContentItem,
  updateContentStatus,
} from "@/server/actions/content";
import { createEvent } from "@/server/actions/events";
import {
  getContentForEdit,
  getContentItem,
  listContentBoard,
  listContentForMonth,
} from "@/server/data/content";
import { db } from "@/server/db";
import { contentCollaborators, contentItems, members, projects } from "@/server/db/schema";
import { createCast, createMember, grantRole, viewerFor, type Cast } from "../helpers/factories";
import { createTestDb } from "../helpers/db";
import { actAs } from "../helpers/state";

let t: Awaited<ReturnType<typeof createTestDb>>;
let cast: Cast;

beforeAll(async () => {
  t = await createTestDb();
  cast = await createCast();
});
afterAll(() => t.close());

const as = (m: { id: string }) => viewerFor(m.id);
type ContentInput = Parameters<typeof createContentItem>[0];

async function make(by: { id: string }, input: Partial<ContentInput> = {}) {
  actAs(await as(by));
  const res = await createContentItem({
    title: `Reel ${Math.random().toString(36).slice(2, 6)}`,
    platform: "instagram_reel",
    ...input,
  });
  if (!res.ok) throw new Error(res.error.message);
  return res.data.id;
}

describe("who can do what (docs/03 §6 canEditContentItem)", () => {
  it("everyone can view; content.manage adds; a 1st year can't", async () => {
    actAs(await as(cast.firstYear));
    const denied = await createContentItem({ title: "My reel", platform: "instagram_reel" });
    expect(!denied.ok && denied.error.code).toBe("forbidden");

    await grantRole(cast.firstYear2.id, "reel_manager");
    const id = await make(cast.firstYear2);
    for (const m of [cast.firstYear, cast.core, cast.honorable, cast.alumni]) {
      expect(await getContentItem(await as(m), id), "viewable by every tier").not.toBeNull();
    }
    // The owner defaults to whoever added it.
    expect((await getContentItem(await as(cast.firstYear), id))?.owner?.id).toBe(cast.firstYear2.id);
  });

  it("the owner or a manager edits, moves and deletes; collaborators and others can't", async () => {
    const id = await make(cast.council, { ownerId: cast.core.id, collaboratorIds: [cast.firstYear.id] });
    expect((await getContentItem(await as(cast.core), id))?.canEdit).toBe(true);
    expect((await getContentItem(await as(cast.firstYear), id))?.canEdit).toBe(false);

    actAs(await as(cast.firstYear));
    const collab = await updateContentStatus({ itemId: id, status: "scripting" });
    expect(!collab.ok && collab.error.code).toBe("forbidden");
    expect((await deleteContentItem({ itemId: id })).ok).toBe(false);

    actAs(await as(cast.core));
    expect(await updateContentStatus({ itemId: id, status: "shooting" })).toEqual({
      ok: true,
      data: { id, status: "shooting" },
    });
    const edit = await updateContentItem({
      itemId: id,
      title: "Renamed by the owner",
      platform: "linkedin",
      ownerId: cast.core.id,
      status: "editing",
    });
    expect(edit.ok).toBe(true);
    expect(await getContentItem(await as(cast.core), id)).toMatchObject({
      title: "Renamed by the owner",
      platform: "linkedin",
      status: "editing",
    });

    actAs(await as(cast.council));
    expect((await deleteContentItem({ itemId: id })).ok).toBe(true);
    expect(await db.select().from(contentItems).where(eq(contentItems.id, id))).toHaveLength(0);
  });
});

describe("links", () => {
  it("dedupes collaborators, drops the owner from them, and rejects inactive people", async () => {
    const id = await make(cast.council, {
      ownerId: cast.core.id,
      collaboratorIds: [cast.core.id, cast.firstYear.id, cast.firstYear.id],
    });
    const rows = await db
      .select()
      .from(contentCollaborators)
      .where(eq(contentCollaborators.contentItemId, id));
    expect(rows.map((r) => r.memberId)).toEqual([cast.firstYear.id]);

    const gone = await createMember({ name: "Gone Member", tier: "core" });
    await db.update(members).set({ status: "inactive" }).where(eq(members.id, gone.id));
    actAs(await as(cast.council));
    const bad = await createContentItem({ title: "X", platform: "x", ownerId: gone.id });
    expect(!bad.ok && bad.error.fieldErrors?.ownerId).toEqual(["Pick an owner from the list."]);
    const badCollab = await createContentItem({ title: "X", platform: "x", collaboratorIds: [gone.id] });
    expect(!badCollab.ok && badCollab.error.fieldErrors?.collaboratorIds).toEqual([
      "Pick collaborators from the list.",
    ]);
  });

  it("only links events and projects the editor can see, and hides a linked project from people who can't", async () => {
    const [proposal] = await db
      .insert(projects)
      .values({
        slug: "secret-proposal",
        title: "Secret proposal",
        kind: "independent",
        status: "proposed",
        proposedBy: cast.council.id,
      })
      .returning({ id: projects.id });
    actAs(await as(cast.council));
    const ev = await createEvent({ name: "Fest", startsOn: "2027-02-14", endsOn: "2027-02-14" });
    if (!ev.ok) throw new Error(ev.error.message);

    const id = await make(cast.council, { projectId: proposal!.id, eventId: ev.data.id });
    expect((await getContentItem(await as(cast.council), id))?.project?.title).toBe("Secret proposal");
    const firstYearView = await getContentItem(await as(cast.firstYear), id);
    expect(firstYearView?.project).toBeNull();
    expect(firstYearView?.event?.id).toBe(ev.data.id);

    await grantRole(cast.attendanceManager.id, "reel_manager");
    actAs(await as(cast.attendanceManager));
    const res = await createContentItem({ title: "Leak", platform: "x", projectId: proposal!.id });
    expect(!res.ok && res.error.fieldErrors?.projectId).toEqual(["That project isn't available."]);

    // The edit form names a linked project the editor can't open without revealing it.
    actAs(await as(cast.council));
    await updateContentItem({
      itemId: id,
      title: "Handover",
      platform: "x",
      ownerId: cast.attendanceManager.id,
      projectId: proposal!.id,
      eventId: ev.data.id,
    });
    const edit = await getContentForEdit(await as(cast.attendanceManager), id);
    expect(edit?.item.projectLabel).toBe("A project you can't open");
    expect(edit?.canEdit).toBe(true);
  });
});

describe("views", () => {
  it("the calendar month uses IST days, and undated ideas sit in their own list", async () => {
    const lateNight = await make(cast.council, { title: "Midnight drop", plannedFor: "2027-02-01T00:30" });
    const endOfJan = await make(cast.council, { title: "Jan finale", plannedFor: "2027-01-31T23:30" });
    const undated = await make(cast.council, { title: "Someday idea" });
    const postedUndated = await make(cast.council, { title: "Old posted", status: "posted" });

    const feb = (await listContentForMonth(await as(cast.firstYear), 2027, 2))!;
    const jan = (await listContentForMonth(await as(cast.firstYear), 2027, 1))!;
    expect(feb.items.map((c) => c.id)).toContain(lateNight);
    expect(feb.items.map((c) => c.id)).not.toContain(endOfJan);
    expect(jan.items.map((c) => c.id)).toContain(endOfJan);
    expect(jan.items.map((c) => c.id)).not.toContain(lateNight);
    expect(feb.unscheduled.map((c) => c.id)).toContain(undated);
    expect(feb.unscheduled.map((c) => c.id)).not.toContain(postedUndated);
  });

  it("the board groups the pipeline by status and lets old posted items drop off", async () => {
    const fresh = await make(cast.council, { title: "Fresh post", status: "posted" });
    const stale = await make(cast.council, { title: "Stale post", status: "posted" });
    await db
      .update(contentItems)
      .set({ updatedAt: new Date(Date.now() - 45 * 86_400_000) })
      .where(eq(contentItems.id, stale));
    const review = await make(cast.council, { title: "Needs a look", status: "review" });

    const board = (await listContentBoard(await as(cast.firstYear)))!;
    expect(Object.keys(board)).toEqual([
      "idea",
      "scripting",
      "shooting",
      "editing",
      "review",
      "scheduled",
      "posted",
    ]);
    expect(board.review.map((c) => c.id)).toContain(review);
    expect(board.posted.map((c) => c.id)).toContain(fresh);
    expect(board.posted.map((c) => c.id)).not.toContain(stale);
  });
});
