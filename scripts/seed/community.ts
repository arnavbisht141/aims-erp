import type { Audience } from "../../src/lib/audience";
import {
  announcementReactions,
  announcementReads,
  announcements,
  comments,
  contentCollaborators,
  contentItems,
  eventOrganizers,
  events,
  memberBadges,
  tasks,
  volunteerSignups,
  volunteerSlots,
} from "../../src/server/db/schema";
import type { ScriptDb } from "../lib/db";
import type { SeedCast } from "./base";

/**
 * Announcements, events and the content calendar (docs/modules/09 §1–3): a pinned post, an
 * important one, wins, tier- and year-only posts, reactions, read state (so some "new" dots show),
 * comments; a planning event with organizers, volunteer slots (one full) and linked tasks, a live
 * workshop series and a finished fair; content items in every pipeline status. Dates are relative
 * to today (IST). Imports only the schema and drizzle.
 */

const DAY = 86_400_000;
const IST_OFFSET = 5.5 * 3_600_000;

function istDate(days: number): string {
  return new Date(Date.now() + IST_OFFSET + days * DAY).toISOString().slice(0, 10);
}

function at(days: number, hour: number, minute = 0): Date {
  const [y, m, d] = istDate(days).split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d, hour, minute) - IST_OFFSET);
}

const ago = (days: number, hour = 12) => at(-days, hour);

export async function seedCommunity(
  db: ScriptDb,
  cast: SeedCast,
  refs: { projects: Record<string, string>; opps: Record<string, string> },
): Promise<void> {
  const id = (key: string) => {
    const v = cast.id[key];
    if (!v) throw new Error(`Unknown cast member: ${key}`);
    return v;
  };
  const anyProject = Object.values(refs.projects)[0] ?? null;

  // ── Announcements ────────────────────────────────────────────────────────
  type A = {
    key: string;
    title: string;
    body: string;
    by: string;
    kind?: "normal" | "win";
    audience?: Audience;
    pinned?: boolean;
    important?: boolean;
    cta?: [string, string];
    daysAgo: number;
    reactions: Record<string, string[]>;
    readBy: string[];
  };
  const ANNOUNCEMENTS: A[] = [
    {
      key: "gbm",
      title: "GBM this Thursday, 5 pm, SPS-13",
      body: "Agenda:\n- Hackathon update from Siddharth\n- **Kaggle team sign-ups** close Sunday\n- Workshop series feedback\n\nIt'll be done by 6. Promise.",
      by: "farhan",
      pinned: true,
      daysAgo: 1,
      reactions: { "👏": ["dev", "ananya", "meher"], "👀": ["arjun", "sara"] },
      readBy: ["ananya", "dev", "riya"],
    },
    {
      key: "hack",
      title: "Hack the Mind registrations close Sunday",
      body: "Teams of 2–4. Healthcare theme. Food is on us, ideas are on you.\n\nVolunteers: grab a slot on the event page.",
      by: "ananya",
      important: true,
      cta: ["Register your team", "https://example.com/hack-the-mind"],
      daysAgo: 2,
      reactions: { "🔥": ["dev", "neel", "aman", "ishaan", "rohan"], "🎉": ["sara"] },
      readBy: ["dev", "neel", "aman", "riya"],
    },
    {
      key: "paper",
      title: "Lavanya's paper got into a NeurIPS workshop",
      body: "Graph ML for drug–target interaction, with two AIMS co-authors. Ask her about the rebuttal saga.",
      by: "ananya",
      kind: "win",
      daysAgo: 4,
      reactions: {
        "🎉": ["dev", "riya", "priya", "farhan", "arjun", "omar"],
        "🔥": ["aman", "neel"],
        "👏": ["mira"],
      },
      readBy: ["dev", "riya", "arjun", "farhan"],
    },
    {
      key: "sih",
      title: "Aman's team placed second at Smart India Hackathon",
      body: "Their LoRA-on-a-laptop pipeline beat 300 teams. Demo at the next GBM.",
      by: "farhan",
      kind: "win",
      daysAgo: 9,
      reactions: { "🔥": ["dev", "vikram", "shruti", "kunal"], "👏": ["ananya", "riya"] },
      readBy: ["dev", "vikram", "arjun", "ananya"],
    },
    {
      key: "sync",
      title: "Co-head sync moved to Monday",
      body: "Same time, same room. Bring your workshop numbers.",
      by: "ananya",
      audience: { kind: "tiers", tiers: ["core", "council"] },
      daysAgo: 3,
      reactions: { "👀": ["dev", "pooja"] },
      readBy: ["dev", "pooja", "neel"],
    },
    {
      key: "buddies",
      title: "First years: your buddy pairings are out",
      body: "Check your email for your senior buddy. Say hi this week. They don't bite.",
      by: "farhan",
      audience: { kind: "years", years: [1] },
      daysAgo: 6,
      reactions: { "😂": ["rohan"], "👏": ["sara", "zoya"] },
      readBy: ["sara", "zoya", "meher"],
    },
    {
      key: "welcome",
      title: "Welcome to the new AIMS workspace",
      body: "Meets, attendance, projects and polls now live in one place. Spot a bug? Tell Arnav.",
      by: "arnav",
      daysAgo: 21,
      reactions: { "🎉": ["ananya", "farhan", "dev", "arjun", "riya", "isha"], "😂": ["kabir"] },
      readBy: ["ananya", "farhan", "dev", "arjun", "riya", "isha", "kabir", "meher", "sara"],
    },
  ];
  const annIds: Record<string, string> = {};
  let reactionCount = 0;
  for (const a of ANNOUNCEMENTS) {
    const createdAt = ago(a.daysAgo, 17);
    const [row] = await db
      .insert(announcements)
      .values({
        title: a.title,
        bodyMd: a.body,
        kind: a.kind ?? "normal",
        audience: a.audience ?? { kind: "all" },
        pinned: !!a.pinned,
        important: !!a.important,
        ctaLabel: a.cta?.[0] ?? null,
        ctaUrl: a.cta?.[1] ?? null,
        authorId: id(a.by),
        createdAt,
        updatedAt: createdAt,
      })
      .returning({ id: announcements.id });
    const annId = row!.id;
    annIds[a.key] = annId;
    const reactions = Object.entries(a.reactions).flatMap(([emoji, who]) =>
      who.map((k) => ({ announcementId: annId, memberId: id(k), emoji })),
    );
    if (reactions.length) await db.insert(announcementReactions).values(reactions);
    reactionCount += reactions.length;
    if (a.readBy.length)
      await db
        .insert(announcementReads)
        .values(a.readBy.map((k) => ({ announcementId: annId, memberId: id(k), readAt: createdAt })));
  }

  const ANN_COMMENTS: { on: string; by: string; body: string; hoursAgo: number }[] = [
    { on: "gbm", by: "arjun", body: "Will there be snacks?", hoursAgo: 20 },
    { on: "gbm", by: "farhan", body: "There are always snacks.", hoursAgo: 19 },
    {
      on: "paper",
      by: "dev",
      body: "Congrats Lavanya! Rebuttal saga story at the next GBM please.",
      hoursAgo: 90,
    },
    { on: "paper", by: "lavanya", body: "Ha, deal. Thanks everyone.", hoursAgo: 85 },
    { on: "hack", by: "ishaan", body: "Can first years team up with co-heads?", hoursAgo: 40 },
    { on: "hack", by: "ananya", body: "Yes, mixed teams are encouraged.", hoursAgo: 38 },
  ];
  for (const c of ANN_COMMENTS) {
    await db.insert(comments).values({
      parentType: "announcement",
      parentId: annIds[c.on]!,
      authorId: id(c.by),
      body: c.body,
      createdAt: new Date(Date.now() - c.hoursAgo * 3_600_000),
    });
  }

  // ── Events, volunteer slots and linked tasks ─────────────────────────────
  type Slot = { title: string; day: number; from: number; to: number; capacity: number; signups: string[] };
  type E = {
    key: string;
    name: string;
    description: string;
    startsIn: number;
    days: number;
    venue: string;
    status: "planning" | "live" | "done";
    by: string;
    organizers: string[];
    slots: Slot[];
  };
  const EVENTS: E[] = [
    {
      key: "hack",
      name: "Hack the Mind 2027",
      description:
        "AIMS's 24-hour hackathon. **Healthcare theme**, teams of 2–4, judges from industry and DTU faculty.",
      startsIn: 18,
      days: 2,
      venue: "SPS-13 and the CS labs, DTU",
      status: "planning",
      by: "siddharth",
      organizers: ["siddharth", "ananya"],
      slots: [
        {
          title: "Registration desk",
          day: 0,
          from: 9,
          to: 12,
          capacity: 4,
          signups: ["arjun", "sara", "meher"],
        },
        { title: "Food and water runs", day: 0, from: 18, to: 21, capacity: 2, signups: ["rohan", "kunal"] },
        { title: "Judging logistics", day: 1, from: 13, to: 17, capacity: 3, signups: ["dev"] },
        { title: "Clean-up crew", day: 1, from: 17, to: 19, capacity: 6, signups: [] },
      ],
    },
    {
      key: "series",
      name: "ML workshop series: spring",
      description: "Six weekly sessions from NumPy to fine-tuning. Notebooks go up after each one.",
      startsIn: -3,
      days: 36,
      venue: "LT-2 and online",
      status: "live",
      by: "pooja",
      organizers: ["pooja", "dev"],
      slots: [{ title: "Session TA, week 2", day: 7, from: 17, to: 19, capacity: 2, signups: ["zoya"] }],
    },
    {
      key: "fair",
      name: "Freshers' tech fair",
      description: "Stalls from every tech society. AIMS ran the live demo corner.",
      startsIn: -40,
      days: 1,
      venue: "OAT, DTU",
      status: "done",
      by: "farhan",
      organizers: ["farhan", "siddharth"],
      slots: [
        {
          title: "Stall duty",
          day: 0,
          from: 10,
          to: 16,
          capacity: 6,
          signups: ["arjun", "ishaan", "tanya", "aditi", "neel"],
        },
      ],
    },
  ];
  const eventIds: Record<string, string> = {};
  const volunteers = new Set<string>();
  let slotCount = 0;
  for (const e of EVENTS) {
    const [row] = await db
      .insert(events)
      .values({
        name: e.name,
        descriptionMd: e.description,
        startsOn: istDate(e.startsIn),
        endsOn: istDate(e.startsIn + e.days - 1),
        venue: e.venue,
        status: e.status,
        createdBy: id(e.by),
        createdAt: ago(Math.max(1, -e.startsIn + 20), 11),
      })
      .returning({ id: events.id });
    const eventId = row!.id;
    eventIds[e.key] = eventId;
    await db.insert(eventOrganizers).values(e.organizers.map((k) => ({ eventId, memberId: id(k) })));
    for (const s of e.slots) {
      const [slot] = await db
        .insert(volunteerSlots)
        .values({
          eventId,
          title: s.title,
          startsAt: at(e.startsIn + s.day, s.from),
          endsAt: at(e.startsIn + s.day, s.to),
          capacity: s.capacity,
        })
        .returning({ id: volunteerSlots.id });
      slotCount++;
      if (s.signups.length) {
        await db
          .insert(volunteerSignups)
          .values(s.signups.map((k) => ({ slotId: slot!.id, memberId: id(k) })));
        for (const k of s.signups) volunteers.add(k);
      }
    }
  }
  // First sign-up earns the Volunteer badge (the action awards it live; the seed does it directly).
  if (volunteers.size) {
    await db
      .insert(memberBadges)
      .values(
        [...volunteers].map((k) => ({ memberId: id(k), badgeKey: "volunteer", celebratedAt: new Date() })),
      )
      .onConflictDoNothing();
  }

  const EVENT_TASKS: {
    title: string;
    to: string;
    by: string;
    status: "todo" | "in_progress" | "done";
    due?: number;
    event: string;
  }[] = [
    {
      title: "Draft the healthcare problem statements",
      to: "lavanya",
      by: "siddharth",
      status: "in_progress",
      due: 7,
      event: "hack",
    },
    {
      title: "Confirm three industry judges",
      to: "siddharth",
      by: "ananya",
      status: "todo",
      due: 10,
      event: "hack",
    },
    {
      title: "Print name badges and lanyards",
      to: "meher",
      by: "siddharth",
      status: "todo",
      due: 16,
      event: "hack",
    },
    {
      title: "Book the CS labs for both days",
      to: "siddharth",
      by: "siddharth",
      status: "done",
      event: "hack",
    },
    { title: "Upload week 1 notebook", to: "pooja", by: "dev", status: "done", event: "series" },
    {
      title: "Find a guest speaker for week 5",
      to: "dev",
      by: "pooja",
      status: "todo",
      due: 14,
      event: "series",
    },
  ];
  await db.insert(tasks).values(
    EVENT_TASKS.map((t) => ({
      title: t.title,
      assigneeId: id(t.to),
      createdBy: id(t.by),
      status: t.status,
      dueDate: t.due === undefined ? null : istDate(t.due),
      contextType: "event",
      contextId: eventIds[t.event]!,
      completedAt: t.status === "done" ? ago(2, 18) : null,
      createdAt: ago(8, 10),
    })),
  );

  // ── Content calendar ─────────────────────────────────────────────────────
  type Status = "idea" | "scripting" | "shooting" | "editing" | "review" | "scheduled" | "posted";
  type Platform =
    "instagram_reel" | "instagram_post" | "instagram_story" | "linkedin" | "x" | "youtube" | "other";
  const CONTENT: {
    title: string;
    platform: Platform;
    status: Status;
    when: [number, number] | null;
    owner: string;
    with?: string[];
    brief?: string;
    postUrl?: string;
    event?: string;
    project?: boolean;
  }[] = [
    {
      title: "Hack the Mind teaser reel",
      platform: "instagram_reel",
      status: "shooting",
      when: [10, 18],
      owner: "isha",
      with: ["sara"],
      event: "hack",
      brief: "15 seconds. Keyboard close-ups, a countdown, the date. No stock footage.",
    },
    {
      title: "Speaker announcement carousel",
      platform: "instagram_post",
      status: "scripting",
      when: [12, 19],
      owner: "isha",
      event: "hack",
    },
    {
      title: "Hackathon countdown stories",
      platform: "instagram_story",
      status: "idea",
      when: [15, 12],
      owner: "isha",
      event: "hack",
    },
    {
      title: "Workshop week 2 recap",
      platform: "linkedin",
      status: "editing",
      when: [2, 19],
      owner: "pooja",
      with: ["isha"],
      event: "series",
      brief: "Three takeaways and the notebook link.",
    },
    {
      title: "Meme Monday: overfitting",
      platform: "instagram_story",
      status: "scheduled",
      when: [1, 12],
      owner: "isha",
    },
    {
      title: "Lavanya's paper, explained in a thread",
      platform: "x",
      status: "review",
      when: [4, 18],
      owner: "lavanya",
      with: ["isha"],
      project: true,
    },
    {
      title: "Kaggle team intro post",
      platform: "linkedin",
      status: "scripting",
      when: [7, 18],
      owner: "dev",
    },
    {
      title: "Behind the scenes: the GPU box tour",
      platform: "youtube",
      status: "idea",
      when: null,
      owner: "ananya",
      brief: "Five-minute walkthrough. Cable management not included.",
    },
    {
      title: "AMA with Kabir: best clip",
      platform: "instagram_reel",
      status: "idea",
      when: null,
      owner: "sara",
    },
    {
      title: "Induction highlights",
      platform: "instagram_reel",
      status: "posted",
      when: [-6, 19],
      owner: "isha",
      postUrl: "https://www.instagram.com/p/example-induction",
    },
    {
      title: "Freshers' fair photo dump",
      platform: "instagram_post",
      status: "posted",
      when: [-38, 20],
      owner: "isha",
      event: "fair",
      postUrl: "https://www.instagram.com/p/example-fair",
    },
  ];
  for (const c of CONTENT) {
    const [row] = await db
      .insert(contentItems)
      .values({
        title: c.title,
        platform: c.platform,
        status: c.status,
        plannedFor: c.when ? at(c.when[0], c.when[1]) : null,
        ownerId: id(c.owner),
        brief: c.brief ?? "",
        postUrl: c.postUrl ?? null,
        eventId: c.event ? eventIds[c.event]! : null,
        projectId: c.project ? anyProject : null,
      })
      .returning({ id: contentItems.id });
    if (c.with?.length)
      await db
        .insert(contentCollaborators)
        .values(c.with.map((k) => ({ contentItemId: row!.id, memberId: id(k) })));
  }

  console.log(
    `  ${ANNOUNCEMENTS.length} announcements (${reactionCount} reactions), ${EVENTS.length} events (${slotCount} slots), ${EVENT_TASKS.length} event tasks, ${CONTENT.length} content items`,
  );
}
