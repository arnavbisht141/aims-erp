import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { setLearningStatus } from "@/server/actions/learning";
import {
  assignResource,
  checkResourceLink,
  reviewResource,
  setResourceBookmark,
  suggestResource,
  updateResource,
  withdrawResource,
} from "@/server/actions/resources";
import {
  canViewResourceById,
  getAssignOptions,
  getResource,
  getResourceReviewCount,
  listResources,
  type ResourceFilters,
} from "@/server/data/resources";
import { db } from "@/server/db";
import { learningItems, memberBadges, notifications, resources } from "@/server/db/schema";
import { fetchLinkPreview } from "@/server/services/link-preview";
import { createTestDb } from "../helpers/db";
import { NOW, createCast, createMember, grantRole, viewerFor, type Cast } from "../helpers/factories";
import { actAs } from "../helpers/state";

// Never fetch real pages from tests.
vi.mock("@/server/services/link-preview", () => ({ fetchLinkPreview: vi.fn(async () => null) }));

let t: Awaited<ReturnType<typeof createTestDb>>;
let cast: Cast;
/** A 1st year with the resource curator role: reviews and assigns, but can't see others' progress. */
let curator: Awaited<ReturnType<typeof createMember>>;
let inactive: Awaited<ReturnType<typeof createMember>>;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  t = await createTestDb();
  cast = await createCast();
  curator = await createMember({ name: "Tara Bose", tier: "member" });
  await grantRole(curator.id, "resource_curator");
  inactive = await createMember({ name: "Quiet Person", tier: "member", status: "inactive" });
});
afterAll(async () => {
  vi.useRealTimers();
  await t.close();
});

type SuggestInput = Parameters<typeof suggestResource>[0];

async function suggest(as: { id: string }, overrides: Partial<SuggestInput> = {}) {
  actAs(await viewerFor(as.id));
  const res = await suggestResource({
    title: "Attention is all you need",
    url: `https://example.com/papers/${randomUUID()}`,
    type: "paper",
    topic: "Deep Learning",
    ...overrides,
  });
  if (!res.ok) throw new Error(JSON.stringify(res.error));
  return res.data;
}

async function published(overrides: Partial<SuggestInput> = {}): Promise<string> {
  return (await suggest(cast.council, overrides)).id;
}

async function ids(who: { id: string }, filters: ResourceFilters = {}) {
  return (await listResources(await viewerFor(who.id), filters)).items.map((r) => r.id);
}

const reviewedNotes = (memberId: string, resourceId: string) =>
  db
    .select()
    .from(notifications)
    .where(
      and(
        eq(notifications.recipientId, memberId),
        eq(notifications.type, "resource.reviewed"),
        eq(notifications.entityId, resourceId),
      ),
    );

describe("suggest and review (module 05 acceptance)", () => {
  it("a suggestion is invisible to other members until it's published", async () => {
    const { id, published: live } = await suggest(cast.firstYear, { title: "fast.ai course" });
    expect(live).toBe(false);

    for (const who of [cast.firstYear2, cast.core, cast.honorable, cast.alumni, cast.attendanceManager]) {
      const v = await viewerFor(who.id);
      expect(await ids(who)).not.toContain(id);
      expect(await ids(who, { view: "pending" })).not.toContain(id); // non-reviewers get their own list instead
      expect(await getResource(v, id)).toBeNull();
      expect(await canViewResourceById(v, id)).toBe(false);
    }

    // The submitter sees it under "My suggestions", not in the library.
    expect(await ids(cast.firstYear)).not.toContain(id);
    expect(await ids(cast.firstYear, { view: "mine" })).toContain(id);
    expect((await getResource(await viewerFor(cast.firstYear.id), id))?.reviewStatus).toBe("pending_review");

    // Reviewers see it in the queue.
    for (const who of [cast.council, curator, cast.techAdmin]) {
      expect(await ids(who, { view: "pending" })).toContain(id);
      expect(await getResource(await viewerFor(who.id), id)).not.toBeNull();
    }

    actAs(await viewerFor(cast.council.id));
    expect(await reviewResource({ id, decision: "publish" })).toMatchObject({
      ok: true,
      data: { reviewStatus: "published" },
    });
    for (const who of [cast.firstYear2, cast.core, cast.alumni]) expect(await ids(who)).toContain(id);

    const [note] = await reviewedNotes(cast.firstYear.id, id);
    expect(note).toMatchObject({ title: "Your resource is live: fast.ai course", link: `/resources/${id}` });
  });

  it("reviewers' own suggestions publish straight away", async () => {
    const { id, published: live } = await suggest(curator);
    expect(live).toBe(true);
    expect(await ids(cast.firstYear2)).toContain(id);
    expect((await getResource(await viewerFor(cast.firstYear2.id), id))?.reviewedBy?.id).toBe(curator.id);
  });

  it("decline: the submitter hears why; only they and reviewers can see the reason", async () => {
    const { id } = await suggest(cast.firstYear2, { title: "Paywalled article" });
    actAs(await viewerFor(curator.id));
    expect((await reviewResource({ id, decision: "decline", reason: "It's behind a paywall." })).ok).toBe(
      true,
    );

    const [note] = await reviewedNotes(cast.firstYear2.id, id);
    expect(note).toMatchObject({
      title: "Your suggestion wasn't published: Paywalled article",
      body: "It's behind a paywall.",
    });

    const mine = await getResource(await viewerFor(cast.firstYear2.id), id);
    expect(mine).toMatchObject({
      reviewStatus: "declined",
      declineReason: "It's behind a paywall.",
      canWithdraw: false,
    });
    expect((await getResource(await viewerFor(cast.council.id), id))?.declineReason).toBe(
      "It's behind a paywall.",
    );
    expect(await getResource(await viewerFor(cast.firstYear.id), id)).toBeNull();
    expect(await getResource(await viewerFor(cast.core.id), id)).toBeNull();

    // Reviewing twice is a conflict, not a silent overwrite.
    actAs(await viewerFor(cast.council.id));
    expect(await reviewResource({ id, decision: "publish" })).toMatchObject({
      ok: false,
      error: { code: "conflict" },
    });
  });

  it("a decline without a reason still tells the submitter something kind", async () => {
    const { id } = await suggest(cast.firstYear);
    actAs(await viewerFor(cast.council.id));
    await reviewResource({ id, decision: "decline" });
    const [note] = await reviewedNotes(cast.firstYear.id, id);
    expect(note?.body).toBe("It didn't make it into the library this time.");
  });

  it("only reviewers can publish or decline", async () => {
    const { id } = await suggest(cast.firstYear);
    for (const who of [cast.core, cast.honorable, cast.firstYear2]) {
      actAs(await viewerFor(who.id));
      expect(await reviewResource({ id, decision: "publish" })).toMatchObject({
        ok: false,
        error: { code: "forbidden" },
      });
    }
  });

  it("the topic must be one of the library's topics", async () => {
    actAs(await viewerFor(cast.firstYear.id));
    const res = await suggestResource({
      title: "Stars",
      url: "https://example.com/stars",
      type: "blog",
      topic: "Astrology",
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.fieldErrors?.topic?.[0]).toBe("Choose a topic from the list.");
  });

  it("stores the site name from the link preview when there is one", async () => {
    vi.mocked(fetchLinkPreview).mockResolvedValueOnce({
      title: "PyTorch docs",
      siteName: "PyTorch",
      finalUrl: "https://example.com/pt",
    });
    const { id } = await suggest(cast.firstYear, {
      url: "https://example.com/pt",
      type: "documentation",
      topic: "Python",
    });
    const [row] = await db
      .select({ siteName: resources.siteName })
      .from(resources)
      .where(eq(resources.id, id));
    expect(row?.siteName).toBe("PyTorch");
  });

  it("the submitter can edit or withdraw only while it's pending", async () => {
    const { id } = await suggest(cast.firstYear, { title: "Draft title" });
    const edit = {
      id,
      title: "Better title",
      url: "https://example.com/better",
      type: "blog" as const,
      topic: "Python",
    };

    actAs(await viewerFor(cast.firstYear2.id));
    expect(await updateResource(edit)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await withdrawResource({ id })).toMatchObject({ ok: false, error: { code: "not_found" } });

    actAs(await viewerFor(cast.firstYear.id));
    expect((await updateResource(edit)).ok).toBe(true);

    actAs(await viewerFor(cast.council.id));
    expect(await withdrawResource({ id })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    await reviewResource({ id, decision: "publish" });

    actAs(await viewerFor(cast.firstYear.id));
    expect(await updateResource({ ...edit, title: "Sneaky edit" })).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    });
    expect(await withdrawResource({ id })).toMatchObject({ ok: false, error: { code: "forbidden" } });

    // Withdrawing a pending one deletes it.
    const pending = await suggest(cast.firstYear);
    actAs(await viewerFor(cast.firstYear.id));
    expect((await withdrawResource({ id: pending.id })).ok).toBe(true);
    expect(await db.select().from(resources).where(eq(resources.id, pending.id))).toHaveLength(0);
  });

  it("awards Curator at five published resources", async () => {
    const keen = await createMember({ name: "Keen Sharer", tier: "core" });
    const badge = () =>
      db
        .select()
        .from(memberBadges)
        .where(and(eq(memberBadges.memberId, keen.id), eq(memberBadges.badgeKey, "curator")));
    const suggestions: string[] = [];
    for (let i = 0; i < 5; i++) suggestions.push((await suggest(keen)).id);
    actAs(await viewerFor(cast.council.id));
    for (const [i, id] of suggestions.entries()) {
      await reviewResource({ id, decision: "publish" });
      expect(await badge()).toHaveLength(i === 4 ? 1 : 0);
    }
  });
});

describe("assigning (modules 05 and 08)", () => {
  let resourceId: string;
  const itemsFor = (rid: string) => db.select().from(learningItems).where(eq(learningItems.resourceId, rid));

  beforeAll(async () => {
    resourceId = await published({
      title: "Andrew Ng's ML course",
      type: "course",
      topic: "Machine Learning",
    });
  });

  it("'all 1st years' gives each active 1st year one item; repeating skips everyone", async () => {
    actAs(await viewerFor(cast.core.id));
    const first = await assignResource({ resourceId, group: "first_years", dueDate: "2027-01-15" });
    expect(first.ok).toBe(true);

    const items = await itemsFor(resourceId);
    const holders = items.map((i) => i.memberId);
    expect(new Set(holders).size).toBe(holders.length);
    expect(holders).toEqual(
      expect.arrayContaining([cast.firstYear.id, cast.firstYear2.id, cast.attendanceManager.id, curator.id]),
    );
    for (const notHolder of [inactive.id, cast.core.id, cast.council.id, cast.honorable.id, cast.alumni.id]) {
      expect(holders).not.toContain(notHolder);
    }
    expect(first.ok && first.data).toEqual({ assigned: items.length, skipped: 0 });
    expect(
      items.every(
        (i) => i.kind === "resource" && i.dueDate === "2027-01-15" && i.assignedBy === cast.core.id,
      ),
    ).toBe(true);

    const again = await assignResource({ resourceId, group: "first_years" });
    expect(again.ok && again.data).toEqual({ assigned: 0, skipped: items.length });
    expect(await itemsFor(resourceId)).toHaveLength(items.length);

    // One notification each, from the first round only.
    const notes = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.type, "learning.assigned"), eq(notifications.entityId, resourceId)));
    expect(notes).toHaveLength(items.length);
    expect(notes.find((n) => n.recipientId === cast.firstYear.id)).toMatchObject({
      title: "New on your learning list: Andrew Ng's ML course",
      body: "Due 15 Jan 2027.",
      link: "/learning",
    });
  });

  it("picked people who already have it are skipped; graduated or inactive people can't be targeted", async () => {
    actAs(await viewerFor(cast.council.id));
    const res = await assignResource({
      resourceId,
      group: "custom",
      memberIds: [cast.firstYear.id, cast.alumni.id, inactive.id],
    });
    expect(res.ok && res.data).toEqual({ assigned: 0, skipped: 1 });
    const none = await assignResource({ resourceId, group: "custom", memberIds: [cast.alumni.id] });
    expect(none).toMatchObject({ ok: false, error: { code: "validation" } });
    const empty = await assignResource({ resourceId, group: "custom", memberIds: [] });
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.error.fieldErrors?.memberIds?.[0]).toBe("Pick at least one person.");
  });

  it("'all co-heads' targets 2nd years only", async () => {
    const rid = await published({ title: "MLOps zoomcamp", type: "course", topic: "MLOps" });
    actAs(await viewerFor(cast.council.id));
    const res = await assignResource({ resourceId: rid, group: "core" });
    expect(res.ok).toBe(true);
    const holders = (await itemsFor(rid)).map((i) => i.memberId);
    expect(holders).toEqual(expect.arrayContaining([cast.core.id, cast.techAdmin.id]));
    expect(holders).not.toContain(cast.firstYear.id);
    expect(holders).not.toContain(cast.council.id);
  });

  it("co-heads, council and curators can assign; 1st years and honorable can't", async () => {
    const rid = await published();
    for (const who of [cast.firstYear, cast.honorable, cast.alumni]) {
      actAs(await viewerFor(who.id));
      expect(
        await assignResource({ resourceId: rid, group: "custom", memberIds: [cast.firstYear2.id] }),
      ).toMatchObject({
        ok: false,
        error: { code: "forbidden" },
      });
    }
    actAs(await viewerFor(curator.id));
    expect(
      await assignResource({ resourceId: rid, group: "custom", memberIds: [cast.firstYear2.id] }),
    ).toMatchObject({
      ok: true,
      data: { assigned: 1 },
    });
  });

  it("only published resources can be assigned", async () => {
    const { id } = await suggest(cast.firstYear);
    actAs(await viewerFor(cast.council.id));
    expect(await assignResource({ resourceId: id, group: "first_years" })).toMatchObject({
      ok: false,
      error: { code: "validation" },
    });
  });

  it("the picker marks who already has it, for assigners only", async () => {
    const options = await getAssignOptions(await viewerFor(cast.core.id), resourceId);
    expect(options?.find((o) => o.id === cast.firstYear.id)?.assigned).toBe(true);
    expect(options?.find((o) => o.id === cast.council.id)?.assigned).toBe(false);
    expect(options?.some((o) => o.id === cast.alumni.id || o.id === inactive.id)).toBe(false);
    expect(JSON.stringify(options)).not.toMatch(/in_progress|completed|not_started/);
    expect(await getAssignOptions(await viewerFor(cast.firstYear.id), resourceId)).toBeNull();
  });

  it("someone's status on a resource is visible to them and learning.view_all only (03 §5.8)", async () => {
    const [item] = await db
      .select()
      .from(learningItems)
      .where(and(eq(learningItems.resourceId, resourceId), eq(learningItems.memberId, cast.firstYear.id)));
    actAs(await viewerFor(cast.firstYear.id));
    expect((await setLearningStatus({ id: item!.id, status: "in_progress" })).ok).toBe(true);

    const own = await getResource(await viewerFor(cast.firstYear.id), resourceId);
    expect(own?.myItem?.status).toBe("in_progress");
    expect(own?.myStatus).toBe("in_progress");
    expect(own?.assignees).toBeNull();

    const peer = await getResource(await viewerFor(cast.firstYear2.id), resourceId);
    expect(peer?.assignees).toBeNull();
    expect(peer?.myStatus).toBe("not_started");

    for (const who of [cast.core, cast.council, cast.honorable]) {
      const detail = await getResource(await viewerFor(who.id), resourceId);
      expect(detail?.assigneeStatusVisible).toBe(true);
      expect(detail?.assignees?.find((a) => a.id === cast.firstYear.id)?.status).toBe("in_progress");
    }

    // The curator needs the names for "Already assigned", but not anyone's progress.
    const forCurator = await getResource(await viewerFor(curator.id), resourceId);
    expect(forCurator?.assigneeStatusVisible).toBe(false);
    expect(forCurator?.assignees?.find((a) => a.id === cast.firstYear.id)).toMatchObject({
      status: null,
      updatedAt: null,
    });
    expect(forCurator?.assignees?.some((a) => a.status !== null)).toBe(false);
  });

  it("'Assigned to me' lists only your own assignments", async () => {
    expect(await ids(cast.firstYear2, { assigned: true })).toContain(resourceId);
    expect(await ids(cast.council, { assigned: true })).not.toContain(resourceId);
  });
});

describe("duplicates, bookmarks, filters and Home", () => {
  it("warns about a link that's already in the library, without revealing hidden suggestions", async () => {
    const live = await published({ url: "https://example.com/guide?utm_source=newsletter", title: "Guide" });
    actAs(await viewerFor(cast.firstYear2.id));
    const dup = await checkResourceLink({ url: "https://www.example.com/guide/" });
    expect(dup.ok && dup.data.duplicate).toEqual({
      kind: "visible",
      id: live,
      title: "Guide",
      reviewStatus: "published",
    });

    const { id: pendingId } = await suggest(cast.firstYear, {
      url: "https://example.com/pending-guide",
      title: "Secret-ish",
    });
    actAs(await viewerFor(cast.firstYear2.id));
    const elsewhere = await checkResourceLink({ url: "https://example.com/pending-guide" });
    expect(elsewhere.ok && elsewhere.data.duplicate).toEqual({ kind: "pending_elsewhere" });
    actAs(await viewerFor(cast.council.id));
    const forReviewer = await checkResourceLink({ url: "https://example.com/pending-guide" });
    expect(forReviewer.ok && forReviewer.data.duplicate).toMatchObject({ kind: "visible", id: pendingId });

    await reviewResource({ id: pendingId, decision: "decline" });
    actAs(await viewerFor(cast.firstYear2.id));
    const declined = await checkResourceLink({ url: "https://example.com/pending-guide" });
    expect(declined.ok && declined.data.duplicate).toBeNull();
  });

  it("bookmarks: your own saved list; can't bookmark what you can't see", async () => {
    const id = await published({ title: "Bookmarkable" });
    actAs(await viewerFor(cast.firstYear.id));
    expect((await setResourceBookmark({ id, bookmarked: true })).ok).toBe(true);
    expect((await setResourceBookmark({ id, bookmarked: true })).ok).toBe(true); // idempotent
    expect(await ids(cast.firstYear, { saved: true })).toContain(id);
    expect(await ids(cast.firstYear2, { saved: true })).not.toContain(id);
    const card = (await listResources(await viewerFor(cast.firstYear.id))).items.find((r) => r.id === id);
    expect(card?.bookmarked).toBe(true);
    await setResourceBookmark({ id, bookmarked: false });
    expect(await ids(cast.firstYear, { saved: true })).not.toContain(id);

    const { id: pending } = await suggest(cast.firstYear2);
    actAs(await viewerFor(cast.firstYear.id));
    expect(await setResourceBookmark({ id: pending, bookmarked: true })).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
  });

  it("type, topic and search filters combine", async () => {
    const video = await published({
      title: "3Blue1Brown neural networks",
      type: "video",
      topic: "Deep Learning",
      description: "Visual intuition for backprop",
    });
    const tool = await published({ title: "Weights & Biases", type: "tool", topic: "MLOps" });
    expect(await ids(cast.firstYear, { type: "video" })).toContain(video);
    expect(await ids(cast.firstYear, { type: "video" })).not.toContain(tool);
    expect(await ids(cast.firstYear, { topic: "MLOps", type: "tool" })).toEqual([tool]);
    expect(await ids(cast.firstYear, { q: "backprop" })).toEqual([video]);
    expect(await ids(cast.firstYear, { q: "100%_" })).toEqual([]); // LIKE wildcards are escaped
  });

  it("counts: suggestions waiting (reviewers only) and your own suggestions", async () => {
    const queue = (await listResources(await viewerFor(cast.council.id), { view: "pending" })).items.length;
    expect(queue).toBeGreaterThan(0);
    for (const who of [cast.council, curator, cast.techAdmin]) {
      const v = await viewerFor(who.id);
      expect(await getResourceReviewCount(v)).toBe(queue);
      expect((await listResources(v)).pendingCount).toBe(queue);
    }
    for (const who of [cast.firstYear, cast.core, cast.honorable]) {
      const v = await viewerFor(who.id);
      expect(await getResourceReviewCount(v)).toBeNull();
      expect((await listResources(v)).pendingCount).toBeNull();
    }
    const mine = await db.select().from(resources).where(eq(resources.submittedBy, cast.firstYear.id));
    expect((await listResources(await viewerFor(cast.firstYear.id))).mineCount).toBe(mine.length);
  });
});
