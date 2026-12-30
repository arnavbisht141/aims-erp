import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  deleteCollabPost,
  expressInterest,
  renewCollabPost,
  saveCollabPost,
  setCollabStatus,
  withdrawInterest,
} from "@/server/actions/collab";
import { proposeProject } from "@/server/actions/projects";
import type { ActionResult } from "@/server/actions/_action";
import {
  getCollabMatchesForHome,
  getCollabPost,
  getCollabPrefill,
  getPeopleWhoMightFit,
  getProposalPrefillFromCollab,
  listCollabPosts,
} from "@/server/data/collab";
import { db } from "@/server/db";
import {
  collabPosts,
  members,
  memberSkills,
  notifications,
  opportunities,
  projectMembers,
  projects,
} from "@/server/db/schema";
import { createTestDb } from "../helpers/db";
import { NOW, createCast, createMember, viewerFor, type Cast } from "../helpers/factories";
import { actAs } from "../helpers/state";

const DAY = 86_400_000;
const SIH = "Team for the Smart India Hackathon";

let t: Awaited<ReturnType<typeof createTestDb>>;
let cast: Cast;
type Person = Awaited<ReturnType<typeof createMember>>;
let zoya: Person;
let neel: Person;
let pooja: Person;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  t = await createTestDb();
  cast = await createCast();
  zoya = await createMember({
    name: "Zoya Ali",
    openToCollab: true,
    phone: "+919811122233",
    phoneVisible: true,
  });
  neel = await createMember({
    name: "Neel Joshi",
    openToCollab: true,
    phone: "+919800000001",
    phoneVisible: false,
  });
  pooja = await createMember({ name: "Pooja Rana", openToCollab: false });
  const inactive = await createMember({ name: "Vikram Bose", openToCollab: true, status: "inactive" });
  const alum = await createMember({ name: "Yash Malik", tier: "alumni", openToCollab: true });
  await db.update(members).set({ openToCollab: true }).where(eq(members.id, cast.firstYear.id));
  await db.insert(memberSkills).values([
    { memberId: cast.firstYear.id, label: "React" },
    { memberId: zoya.id, label: "React" },
    { memberId: zoya.id, label: "Machine Learning" },
    { memberId: neel.id, label: "react" },
    { memberId: pooja.id, label: "React" },
    { memberId: pooja.id, label: "Machine Learning" },
    { memberId: inactive.id, label: "React" },
    { memberId: alum.id, label: "React" },
  ]);
});
afterAll(async () => {
  vi.useRealTimers();
  await t.close();
});

type Who = { id: string };
async function as(who: Who) {
  actAs(await viewerFor(who.id));
}
const view = (who: Who) => viewerFor(who.id);
function ok<T>(res: ActionResult<T>): T {
  if (!res.ok)
    throw new Error(`${res.error.code}: ${res.error.message} ${JSON.stringify(res.error.fieldErrors ?? {})}`);
  return res.data;
}
const code = (res: ActionResult<unknown>) => (res.ok ? "ok" : res.error.code);
const openIds = async (who: Who) => (await listCollabPosts(await view(who))).map((p) => p.id);

describe("posting, interest and matching (docs/modules/03 §2, D-020)", () => {
  let postId: string;

  it("any member can post; posts expire 30 days out", async () => {
    await as(cast.firstYear);
    postId = ok(
      await saveCollabPost({
        kind: "hackathon_team",
        title: SIH,
        body: "Building a crop-disease detector.",
        skills: ["React", "Machine Learning"],
        commitment: "Weekends till March",
      }),
    ).postId;
    const [row] = await db.select().from(collabPosts).where(eq(collabPosts.id, postId));
    expect(row?.expiresAt.getTime()).toBe(NOW.getTime() + 30 * DAY);
    expect(await openIds(cast.firstYear2)).toContain(postId);
  });

  it("“People who might fit” lists only opted-in active members, ranked by overlap, never the author", async () => {
    const fits = await getPeopleWhoMightFit(await view(cast.firstYear), postId);
    // Pooja has both skills but didn't opt in; Vikram is deactivated; Yash is an alum; Arjun wrote it.
    expect(fits.map((f) => [f.name, f.overlap.length])).toEqual([
      ["Zoya Ali", 2],
      ["Neel Joshi", 1],
    ]);
    expect(JSON.stringify(fits)).not.toContain("@example.com");
  });

  it("“I'm interested” notifies the author once; tapping again edits the note", async () => {
    await as(zoya);
    expect(ok(await expressInterest({ postId, note: "I did SIH last year" })).first).toBe(true);
    expect(ok(await expressInterest({ postId, note: "I did SIH last year, and I know PyTorch" })).first).toBe(
      false,
    );
    const toAuthor = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.type, "collab.interest"), eq(notifications.entityId, postId)));
    expect(toAuthor).toHaveLength(1);
    expect(toAuthor[0]).toMatchObject({
      recipientId: cast.firstYear.id,
      link: `/collab/${postId}`,
      body: "I did SIH last year",
    });

    await as(neel);
    ok(await expressInterest({ postId }));
    await as(cast.firstYear);
    expect(code(await expressInterest({ postId }))).toBe("conflict");
  });

  it("only the author (or council) sees who's interested, with phone only if they share it", async () => {
    const authorView = await getCollabPost(await view(cast.firstYear), postId);
    expect(authorView?.interestCount).toBe(2);
    expect(authorView?.interested.map((p) => [p.name, p.note, p.email, p.phone]).sort()).toEqual([
      ["Neel Joshi", null, neel.email, null],
      ["Zoya Ali", "I did SIH last year, and I know PyTorch", zoya.email, "+919811122233"],
    ]);
    expect((await getCollabPost(await view(cast.council), postId))?.interested).toHaveLength(2);

    const outsider = await getCollabPost(await view(cast.firstYear2), postId);
    expect(outsider).toMatchObject({ canEdit: false, interested: [], interestCount: 2 });
    expect(JSON.stringify(outsider)).not.toContain(zoya.email);
    expect(await getCollabPost(await view(zoya), postId)).toMatchObject({
      viewerInterested: true,
      viewerNote: "I did SIH last year, and I know PyTorch",
      interested: [],
    });
  });

  it("withdrawing interest takes you off the list", async () => {
    await as(neel);
    ok(await withdrawInterest({ postId }));
    expect((await getCollabPost(await view(cast.firstYear), postId))?.interested.map((p) => p.name)).toEqual([
      "Zoya Ali",
    ]);
  });

  it("only the author or council edits or deletes a post", async () => {
    await as(cast.firstYear2);
    expect(code(await saveCollabPost({ postId, kind: "other", title: "Hijacked" }))).toBe("forbidden");
    expect(code(await deleteCollabPost({ postId }))).toBe("forbidden");
    await as(cast.council);
    ok(
      await saveCollabPost({
        postId,
        kind: "hackathon_team",
        title: SIH,
        skills: ["React", "Machine Learning"],
        commitment: "Weekends",
      }),
    );
    expect((await getCollabPost(await view(cast.firstYear), postId))?.commitment).toBe("Weekends");
  });

  it("filters by kind and skill (any case); “matches my skills” ranks by overlap and skips your own posts", async () => {
    await as(zoya);
    const { postId: zoyasPost } = ok(
      await saveCollabPost({ kind: "study_buddy", title: "React study group", skills: ["react"] }),
    );
    const v = await view(zoya);
    expect((await listCollabPosts(v, { kind: "study_buddy" })).map((p) => p.title)).toEqual([
      "React study group",
    ]);
    expect((await listCollabPosts(v, { skills: ["machine learning"] })).map((p) => p.title)).toEqual([SIH]);
    const matches = await listCollabPosts(v, { matches: true });
    expect(matches.map((p) => p.id)).not.toContain(zoyasPost);
    expect(matches[0]).toMatchObject({ title: SIH, matchedSkills: ["React", "Machine Learning"] });
    expect((await listCollabPosts(v, { tab: "interested" })).map((p) => p.title)).toEqual([SIH]);
    expect((await listCollabPosts(v, { tab: "yours" })).map((p) => p.title)).toEqual(["React study group"]);
  });

  it("Home suggests open posts by others that need your skills, minus ones you've answered", async () => {
    const forPooja = (await getCollabMatchesForHome(await view(pooja), 5)).map((m) => m.title);
    expect(forPooja).toEqual([SIH, "React study group"]);
    expect((await getCollabMatchesForHome(await view(pooja), 1))[0]).toEqual({
      id: postId,
      title: SIH,
      kind: "hackathon_team",
      authorName: "Arjun Nair",
      skills: ["React", "Machine Learning"],
    });
    // Zoya already said she's interested in SIH, and wrote the study group herself.
    expect(await getCollabMatchesForHome(await view(zoya), 5)).toEqual([]);
    // No skills on the profile, no suggestions.
    expect(await getCollabMatchesForHome(await view(cast.core), 5)).toEqual([]);
  });
});

describe("expiry, renew and close", () => {
  let oldPost: string;

  beforeAll(async () => {
    const [p] = await db
      .insert(collabPosts)
      .values({
        authorId: cast.firstYear2.id,
        kind: "study_buddy",
        title: "DSA study buddy",
        skills: ["DSA"],
        expiresAt: new Date(NOW.getTime() - DAY),
      })
      .returning();
    oldPost = p!.id;
  });

  it("an expired post leaves the board and can't take interest, but stays under the author's posts", async () => {
    expect(await openIds(cast.core)).not.toContain(oldPost);
    expect((await getCollabPost(await view(cast.core), oldPost))?.isOpen).toBe(false);
    await as(cast.core);
    expect(code(await expressInterest({ postId: oldPost }))).toBe("conflict");
    expect((await listCollabPosts(await view(cast.firstYear2), { tab: "yours" })).map((p) => p.id)).toContain(
      oldPost,
    );
  });

  it("only the author (or council) renews, closes or reopens it", async () => {
    await as(cast.core);
    expect(code(await renewCollabPost({ postId: oldPost }))).toBe("forbidden");
    expect(code(await setCollabStatus({ postId: oldPost, status: "closed" }))).toBe("forbidden");

    await as(cast.firstYear2);
    const { expiresAt } = ok(await renewCollabPost({ postId: oldPost }));
    expect(expiresAt.getTime()).toBe(NOW.getTime() + 30 * DAY);
    expect(await openIds(cast.core)).toContain(oldPost);

    ok(await setCollabStatus({ postId: oldPost, status: "closed" }));
    expect(await openIds(cast.core)).not.toContain(oldPost);
    await as(cast.core);
    expect(code(await expressInterest({ postId: oldPost }))).toBe("conflict");

    await as(cast.council);
    ok(await setCollabStatus({ postId: oldPost, status: "open" }));
    expect(await openIds(cast.core)).toContain(oldPost);
  });
});

describe("links to projects and opportunities", () => {
  let projectId: string;

  beforeAll(async () => {
    const [p] = await db
      .insert(projects)
      .values({ slug: "mess-bot", title: "Mess bot", kind: "independent", status: "active" })
      .returning();
    projectId = p!.id;
    await db.insert(projectMembers).values({ projectId, memberId: cast.firstYear.id, role: "lead" });
  });

  it("a post can link only a project you're on", async () => {
    await as(cast.firstYear2);
    const res = await saveCollabPost({ kind: "teammates_for_project", title: "Need a designer", projectId });
    expect(!res.ok && res.error.fieldErrors?.projectId).toEqual(["Pick one of your own projects."]);
    await as(cast.firstYear);
    const { postId } = ok(
      await saveCollabPost({
        kind: "teammates_for_project",
        title: "Need a designer for Mess bot",
        projectId,
        skills: ["Figma"],
      }),
    );
    expect((await getCollabPost(await view(cast.firstYear2), postId))?.project).toEqual({
      slug: "mess-bot",
      title: "Mess bot",
    });
  });

  it("opportunity links and /collab/new prefill only resolve what the viewer can see", async () => {
    const [open] = await db
      .insert(opportunities)
      .values({
        title: "Smart India Hackathon 2027",
        organisation: "Ministry of Education",
        type: "hackathon",
        link: "https://sih.example.com",
        postedBy: cast.core.id,
      })
      .returning();
    const [hidden] = await db
      .insert(opportunities)
      .values({
        title: "Too good to be true",
        organisation: "Unknown",
        type: "other",
        link: "https://spam.example.com",
        postedBy: cast.core.id,
        hiddenAt: NOW,
      })
      .returning();
    const sara = await view(cast.firstYear2);
    expect((await getCollabPrefill(sara, { opportunity: open!.id })).opportunity).toEqual({
      id: open!.id,
      title: "Smart India Hackathon 2027",
    });
    expect((await getCollabPrefill(sara, { opportunity: hidden!.id })).opportunity).toBeNull();
    expect((await getCollabPrefill(sara, { opportunity: "not-a-uuid" })).opportunity).toBeNull();
    // A project prefills only for someone on its team.
    expect((await getCollabPrefill(sara, { project: "mess-bot" })).project).toBeNull();
    expect((await getCollabPrefill(await view(cast.firstYear), { project: "mess-bot" })).project).toEqual({
      id: projectId,
      title: "Mess bot",
    });

    await as(cast.firstYear2);
    const bad = await saveCollabPost({ kind: "hackathon_team", title: "Team?", opportunityId: hidden!.id });
    expect(!bad.ok && bad.error.fieldErrors?.opportunityId).toEqual(["That opportunity isn't available."]);
    const { postId } = ok(
      await saveCollabPost({ kind: "hackathon_team", title: "Team for SIH 2027", opportunityId: open!.id }),
    );
    expect((await getCollabPost(sara, postId))?.opportunity).toEqual({
      id: open!.id,
      title: "Smart India Hackathon 2027",
    });
  });
});

describe("turning a post into a proposal", () => {
  it("prefills the form from the post, and links the post back only for its author", async () => {
    await as(cast.firstYear2);
    const { postId } = ok(
      await saveCollabPost({
        kind: "research_partner",
        title: "Partner for a paper on Hindi speech recognition",
        body: "Low-resource speech.",
        skills: ["PyTorch", "Speech"],
        commitment: "5 hrs a week",
      }),
    );
    expect(await getProposalPrefillFromCollab(await view(cast.firstYear2), postId)).toEqual({
      fromCollabId: postId,
      title: "Partner for a paper on Hindi speech recognition",
      descriptionMd: "Low-resource speech.\n\nCommitment: 5 hrs a week",
      tags: ["PyTorch", "Speech"],
      roles: [{ title: "Teammate", skills: ["PyTorch", "Speech"], slots: 1 }],
    });
    const linkedProject = async () =>
      (await db.select().from(collabPosts).where(eq(collabPosts.id, postId)))[0]?.projectId;

    // Someone else proposing from it doesn't take over the post.
    await as(cast.core);
    ok(
      await proposeProject({
        title: "Hindi ASR",
        tagline: "Speech recognition for Hindi",
        kind: "research",
        fromCollabId: postId,
      }),
    );
    expect(await linkedProject()).toBeNull();

    await as(cast.firstYear2);
    const { projectId } = ok(
      await proposeProject({
        title: "Hindi ASR paper",
        tagline: "Speech recognition for Hindi",
        kind: "research",
        fromCollabId: postId,
      }),
    );
    expect(await linkedProject()).toBe(projectId);
  });
});
