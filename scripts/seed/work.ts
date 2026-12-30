import { desc, inArray } from "drizzle-orm";
import type { Audience } from "../../src/lib/audience";
import {
  comments,
  meets,
  mentions,
  pollOptions,
  polls,
  pollVotes,
  projects,
  tasks,
} from "../../src/server/db/schema";
import type { ScriptDb } from "../lib/db";
import type { SeedCast } from "./base";

/**
 * Tasks, comments and polls (docs/modules/06, 07): tasks in every status with due dates that are
 * overdue, due today, upcoming and missing; comment threads with an @mention; and polls that are
 * open (results after you vote), open (results after close), always-visible, and closed with a
 * decision record. Every poll has votes. Arjun (1st year) is left with polls still to vote on.
 * Dates are relative to today (IST). Imports only the schema and drizzle.
 */

const DAY = 86_400_000;
const IST_OFFSET = 5.5 * 3_600_000;

/** Today's IST calendar date shifted by `days`, as YYYY-MM-DD. */
function istDate(days: number): string {
  return new Date(Date.now() + IST_OFFSET + days * DAY).toISOString().slice(0, 10);
}

/** IST wall-clock time `days` from today. */
function at(days: number, hour: number, minute = 0): Date {
  const [y, m, d] = istDate(days).split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d, hour, minute) - IST_OFFSET);
}

const ago = (days: number, hour = 12) => at(-days, hour);
const token = (name: string, id: string) => `@[${name}](${id})`;

export async function seedWork(db: ScriptDb, cast: SeedCast): Promise<void> {
  const id = (key: string) => {
    const v = cast.id[key];
    if (!v) throw new Error(`Unknown cast member: ${key}`);
    return v;
  };

  // Optional contexts from other modules' seeds (they may be empty while those are in progress).
  const [project] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(inArray(projects.status, ["active"]))
    .limit(1);
  const [meet] = await db.select({ id: meets.id }).from(meets).orderBy(desc(meets.startsAt)).limit(1);

  // ── Tasks ────────────────────────────────────────────────────────────────
  type T = {
    key: string;
    title: string;
    to: string;
    by: string;
    status: "todo" | "in_progress" | "done";
    due?: number;
    doneAgo?: number;
    createdAgo: number;
    description?: string;
    context?: { type: string; id: string };
  };
  const TASKS: T[] = [
    {
      key: "room",
      title: "Book SPS-13 for Thursday's GBM",
      to: "farhan",
      by: "ananya",
      status: "todo",
      due: 2,
      createdAgo: 3,
      description: "The usual room. If it's taken, LT-2 works too.",
    },
    {
      key: "deck",
      title: "Draft the hackathon sponsor deck",
      to: "siddharth",
      by: "ananya",
      status: "in_progress",
      due: 5,
      createdAgo: 6,
      description:
        "Start from last year's deck. Update the numbers:\n- registrations\n- countries\n- prize pool",
    },
    {
      key: "slides",
      title: "Upload last week's workshop slides",
      to: "pooja",
      by: "farhan",
      status: "todo",
      due: -2,
      createdAgo: 8,
      context: meet ? { type: "meet", id: meet.id } : undefined,
    },
    {
      key: "gpu",
      title: "Fix the GPU box's CUDA drivers",
      to: "ananya",
      by: "arnav",
      status: "in_progress",
      createdAgo: 4,
      description: "nvidia-smi fails after the last update. Roll back or pin the driver.",
    },
    {
      key: "syllabus",
      title: "Write the beginner track syllabus",
      to: "dev",
      by: "ananya",
      status: "todo",
      due: 10,
      createdAgo: 2,
      context: project ? { type: "project", id: project.id } : undefined,
    },
    {
      key: "reading",
      title: "Get the reading group paper list from Lavanya",
      to: "arjun",
      by: "dev",
      status: "todo",
      due: 3,
      createdAgo: 1,
    },
    {
      key: "sheet",
      title: "Set up the attendance sheet for Thursday",
      to: "meher",
      by: "farhan",
      status: "done",
      due: -1,
      doneAgo: 1,
      createdAgo: 5,
    },
    {
      key: "poster",
      title: "Design the induction poster",
      to: "isha",
      by: "farhan",
      status: "done",
      due: -4,
      doneAgo: 5,
      createdAgo: 12,
    },
    {
      key: "rag",
      title: "Test the mess-menu RAG bot before the demo",
      to: "ishaan",
      by: "aman",
      status: "in_progress",
      due: 1,
      createdAgo: 3,
    },
    {
      key: "pizza",
      title: "Order pizza for hack night",
      to: "siddharth",
      by: "farhan",
      status: "todo",
      due: 0,
      createdAgo: 2,
      description: "Twelve large. Half veg, half paneer. Get a receipt for Mira.",
    },
    {
      key: "ama",
      title: "Send the alumni AMA invite to Kabir",
      to: "riya",
      by: "ananya",
      status: "done",
      doneAgo: 6,
      createdAgo: 9,
    },
    {
      key: "pr",
      title: "Review Zoya's first pull request",
      to: "neel",
      by: "neel",
      status: "todo",
      due: 4,
      createdAgo: 1,
    },
    {
      key: "board",
      title: "Clean up the project ideas board",
      to: "vikram",
      by: "ananya",
      status: "todo",
      createdAgo: 7,
    },
    {
      key: "notebook",
      title: "Prepare the PyTorch basics notebook",
      to: "pooja",
      by: "pooja",
      status: "in_progress",
      due: 6,
      createdAgo: 2,
    },
    {
      key: "mock",
      title: "Share the mock interview sign-up form",
      to: "mira",
      by: "farhan",
      status: "todo",
      due: 8,
      createdAgo: 1,
    },
    {
      key: "feedback",
      title: "Ask Sara for poster feedback",
      to: "arjun",
      by: "ananya",
      status: "done",
      doneAgo: 2,
      createdAgo: 4,
    },
    {
      key: "kaggle",
      title: "Collect Kaggle team sign-ups",
      to: "dev",
      by: "ananya",
      status: "in_progress",
      due: -1,
      createdAgo: 10,
    },
  ];
  const taskIds: Record<string, string> = {};
  for (const t of TASKS) {
    const [row] = await db
      .insert(tasks)
      .values({
        title: t.title,
        description: t.description ?? "",
        assigneeId: id(t.to),
        createdBy: id(t.by),
        status: t.status,
        dueDate: t.due === undefined ? null : istDate(t.due),
        contextType: t.context?.type ?? null,
        contextId: t.context?.id ?? null,
        completedAt: t.status === "done" ? ago(t.doneAgo ?? 0, 18) : null,
        createdAt: ago(t.createdAgo, 10),
      })
      .returning({ id: tasks.id });
    taskIds[t.key] = row!.id;
  }

  // ── Polls ────────────────────────────────────────────────────────────────
  type P = {
    key: string;
    question: string;
    description?: string;
    by: string;
    visibility: "always" | "after_vote" | "after_close";
    audience: Audience;
    closesAt: Date | null;
    createdAgo: number;
    closed?: { agoDays: number; outcome: string };
    options: string[];
    /** cast key → option index */
    votes: Record<string, number>;
  };
  const POLLS: P[] = [
    {
      key: "gbm",
      question: "Which day works for the next GBM?",
      description: "We'll book the room as soon as this closes.",
      by: "farhan",
      visibility: "after_vote",
      audience: { kind: "all" },
      closesAt: at(3, 21),
      createdAgo: 1,
      options: ["Thursday, 5 pm", "Friday, 5 pm", "Saturday, 11 am"],
      votes: {
        dev: 0,
        ananya: 0,
        riya: 0,
        meher: 1,
        sara: 0,
        ishaan: 2,
        neel: 1,
        pooja: 0,
        vikram: 0,
        isha: 1,
        farhan: 0,
        lavanya: 2,
        mira: 0,
      },
    },
    {
      key: "auditorium",
      question: "Should hack night move to the auditorium?",
      by: "ananya",
      visibility: "after_close",
      audience: { kind: "tiers", tiers: ["core", "council"] },
      closesAt: at(5, 20),
      createdAgo: 2,
      options: ["Yes, move it", "No, keep SPS-13"],
      votes: { dev: 0, neel: 1, vikram: 0, aman: 0, farhan: 1, siddharth: 0, mira: 1 },
    },
    {
      key: "workshop",
      question: "What should the next beginner workshop cover?",
      description: "First years only. Pick the one you'd actually show up for.",
      by: "pooja",
      visibility: "always",
      audience: { kind: "years", years: [1] },
      closesAt: null,
      createdAgo: 3,
      options: ["Git and GitHub", "Kaggle basics", "Intro to PyTorch", "Linear algebra refresher"],
      votes: { meher: 2, sara: 0, ishaan: 2, tanya: 3, rohan: 2, aditi: 1, kunal: 0, zoya: 2 },
    },
    {
      key: "theme",
      question: "Theme for the spring hackathon?",
      by: "ananya",
      visibility: "after_vote",
      audience: { kind: "all" },
      closesAt: ago(10, 21),
      createdAgo: 17,
      closed: { agoDays: 10, outcome: "Healthcare it is. Problem statements drop next week." },
      options: ["Climate", "Healthcare", "Education"],
      votes: {
        arjun: 1,
        dev: 1,
        ananya: 1,
        riya: 0,
        meher: 2,
        sara: 1,
        ishaan: 0,
        tanya: 1,
        rohan: 2,
        neel: 1,
        pooja: 2,
        vikram: 0,
        isha: 1,
        aman: 1,
        farhan: 1,
        lavanya: 1,
        siddharth: 0,
        mira: 2,
      },
    },
    {
      key: "induction",
      question: "Induction format this year?",
      by: "riya",
      visibility: "after_close",
      audience: { kind: "tiers", tiers: ["council"] },
      closesAt: null,
      createdAgo: 40,
      closed: { agoDays: 33, outcome: "Two shorter sessions, a week apart." },
      options: ["One long session", "Two shorter sessions"],
      votes: { ananya: 1, farhan: 1, lavanya: 0, siddharth: 1, mira: 1 },
    },
  ];
  const pollIds: Record<string, string> = {};
  let voteCount = 0;
  for (const p of POLLS) {
    const [poll] = await db
      .insert(polls)
      .values({
        question: p.question,
        description: p.description ?? "",
        resultsVisibility: p.visibility,
        audience: p.audience,
        closesAt: p.closesAt,
        status: p.closed ? "closed" : "open",
        outcome: p.closed?.outcome ?? null,
        closedAt: p.closed ? ago(p.closed.agoDays, 21) : null,
        createdBy: id(p.by),
        createdAt: ago(p.createdAgo, 11),
      })
      .returning({ id: polls.id });
    const pollId = poll!.id;
    pollIds[p.key] = pollId;
    const options = await db
      .insert(pollOptions)
      .values(p.options.map((label, position) => ({ pollId, label, position })))
      .returning({ id: pollOptions.id, position: pollOptions.position });
    const optionAt = (i: number) => options.find((o) => o.position === i)!.id;
    const votedAt = p.closed ? ago(p.closed.agoDays + 1, 15) : ago(Math.max(0, p.createdAgo - 1), 15);
    const rows = Object.entries(p.votes).map(([key, idx]) => ({
      pollId,
      optionId: optionAt(idx),
      memberId: id(key),
      votedAt,
    }));
    if (rows.length) await db.insert(pollVotes).values(rows);
    voteCount += rows.length;
  }

  // ── Comments (with one @mention) ─────────────────────────────────────────
  type C = {
    parent: "task" | "poll";
    on: string;
    by: string;
    body: string;
    hoursAgo: number;
    mention?: string;
    edited?: boolean;
  };
  const COMMENTS: C[] = [
    {
      parent: "task",
      on: "deck",
      by: "ananya",
      body: "Last year's deck is in the Drive under Sponsors/2026.",
      hoursAgo: 60,
    },
    {
      parent: "task",
      on: "deck",
      by: "siddharth",
      body: `On it. ${token("Ananya Iyer", id("ananya"))} can you sanity-check the numbers slide by Friday?`,
      hoursAgo: 30,
      mention: "ananya",
    },
    { parent: "task", on: "deck", by: "ananya", body: "Yep, send it over when it's ready.", hoursAgo: 28 },
    {
      parent: "task",
      on: "gpu",
      by: "arnav",
      body: "Driver 550 broke nvidia-smi again. Rolling back to 535 for now.",
      hoursAgo: 20,
      edited: true,
    },
    {
      parent: "task",
      on: "gpu",
      by: "ananya",
      body: "Thanks. Pin it this time so unattended upgrades leave it alone.",
      hoursAgo: 18,
    },
    {
      parent: "task",
      on: "slides",
      by: "farhan",
      body: "Slides are still missing from the workshop folder. People are asking.",
      hoursAgo: 26,
    },
    {
      parent: "task",
      on: "reading",
      by: "dev",
      body: "No rush. Ask in the channel if anything in the list looks scary.",
      hoursAgo: 10,
    },
    {
      parent: "poll",
      on: "gbm",
      by: "dev",
      body: "Friday clashes with the coding club meetup, just so you know.",
      hoursAgo: 14,
    },
    {
      parent: "poll",
      on: "gbm",
      by: "riya",
      body: "Thursday works best for the 4th years. Placements eat our Fridays.",
      hoursAgo: 9,
    },
    {
      parent: "poll",
      on: "theme",
      by: "lavanya",
      body: "Happy to help write the healthcare problem statements. https://example.com/ps-draft",
      hoursAgo: 230,
    },
  ];
  for (const c of COMMENTS) {
    const parentId = c.parent === "task" ? taskIds[c.on]! : pollIds[c.on]!;
    const createdAt = new Date(Date.now() - c.hoursAgo * 3_600_000);
    const [row] = await db
      .insert(comments)
      .values({
        parentType: c.parent,
        parentId,
        authorId: id(c.by),
        body: c.body,
        createdAt,
        editedAt: c.edited ? new Date(createdAt.getTime() + 15 * 60_000) : null,
      })
      .returning({ id: comments.id });
    if (c.mention) await db.insert(mentions).values({ commentId: row!.id, memberId: id(c.mention) });
  }

  // A comment a moderator removed: hidden from the thread, the row stays (soft delete).
  await db.insert(comments).values({
    parentType: "poll",
    parentId: pollIds.gbm!,
    authorId: id("rohan"),
    body: "this poll is rigged lol",
    createdAt: new Date(Date.now() - 12 * 3_600_000),
    deletedAt: new Date(Date.now() - 11 * 3_600_000),
    deletedBy: id("ananya"),
  });

  console.log(
    `  ${TASKS.length} tasks, ${POLLS.length} polls (${voteCount} votes), ${COMMENTS.length + 1} comments`,
  );
}
