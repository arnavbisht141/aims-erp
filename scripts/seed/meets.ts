import { and, eq, inArray, isNull } from "drizzle-orm";
import { DEFAULT_SETTINGS } from "../../src/lib/settings";
import {
  attendanceImports,
  attendanceRecords,
  meetCustomAudience,
  meetDocuments,
  meetMinutes,
  meets,
  memberAliases,
  memberBadges,
  memberEmails,
  members,
  projectMembers,
} from "../../src/server/db/schema";
import { buildRoster, type RosterMember } from "../../src/server/services/attendance/match";
import { parseFreeText } from "../../src/server/services/attendance/parse";
import { buildDraft } from "../../src/server/services/attendance/pipeline";
import type { ScriptDb } from "../lib/db";
import type { SeedCast } from "./base";

/**
 * Meets and attendance (docs/modules/02): past meets of every type with attendance in every state
 * (present, extras, absent with an accepted, pending, rejected or no reason), a committed text
 * import, an open draft waiting for review, a meet that still needs finalising, minutes and links,
 * and the upcoming calendar. Dates are relative to today (IST), so Home always has an "up next".
 *
 * Imports only the schema and the pure attendance pipeline (no server-only modules).
 */

type Audience = typeof meets.$inferInsert.audience;
type Excuse = {
  status: "pending" | "accepted" | "rejected";
  reason: string;
  category: string;
  note?: string;
  reviewer?: string;
};
type Mark = { status: "present" | "absent"; expected?: boolean; minutes?: number; excuse?: Excuse };
type SeededMeet = { id: string; endsAt: Date };

const HOUR = 3_600_000;
const IST = 5.5 * HOUR;
const MEET_CODES = [
  "hzq-vkdn-wpe",
  "rmt-gyxa-cbo",
  "pwe-ndkz-yfa",
  "kbs-qatv-mrh",
  "dgn-xwup-ezl",
  "fqy-celo-svb",
  "tjw-mbra-qek",
];

/** A wall-clock time in Asia/Kolkata, `days` from today. */
function ist(days: number, hhmm: string): Date {
  const today = new Date(Date.now() + IST);
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + days, h ?? 0, m ?? 0) - IST,
  );
}

export async function seedMeets(
  db: ScriptDb,
  cast: SeedCast,
  projects: Record<string, string>,
): Promise<void> {
  const id = (key: string) => {
    const v = cast.id[key];
    if (!v) throw new Error(`seedMeets: no cast member "${key}"`);
    return v;
  };
  const meher = id("meher"); // 1st year with the attendance manager role
  const farhan = id("farhan"); // council, runs the GBMs
  const nia = id("nia"); // signed up today, not onboarded: no history

  // Everyone else joined before the first seeded meet. The expected audience of a meet only counts
  // people on the roster by then (docs/modules/02 §1), so finalising a seeded meet behaves for real.
  const joinedEarly = cast.all.filter((m) => m !== nia);
  await db
    .update(members)
    .set({ createdAt: ist(-120, "10:00") })
    .where(inArray(members.id, joinedEarly));
  const studying = (...years: (1 | 2 | 3 | 4)[]) =>
    years.flatMap((y) => cast.byYear[y]).filter((m) => m !== nia);
  const everyone = studying(1, 2, 3, 4);

  let codes = 0;
  async function meet(input: {
    title: string;
    type: string;
    mode: "online" | "offline" | "hybrid";
    startsAt: Date;
    minutes: number;
    audience: Audience;
    by: string;
    status?: "scheduled" | "completed" | "cancelled";
    description?: string;
    location?: string;
    link?: boolean;
    countsTowardStats?: boolean;
    projectId?: string;
    custom?: string[];
  }): Promise<SeededMeet> {
    const endsAt = new Date(input.startsAt.getTime() + input.minutes * 60_000);
    const status = input.status ?? (endsAt.getTime() < Date.now() ? "completed" : "scheduled");
    const [m] = await db
      .insert(meets)
      .values({
        title: input.title,
        description: input.description ?? null,
        type: input.type,
        mode: input.mode,
        startsAt: input.startsAt,
        endsAt,
        location: input.location ?? null,
        meetLink: input.link ? `https://meet.google.com/${MEET_CODES[codes++ % MEET_CODES.length]}` : null,
        audience: input.audience,
        projectId: input.projectId ?? null,
        countsTowardStats: input.countsTowardStats ?? true,
        status,
        finalizedAt: status === "completed" ? new Date(endsAt.getTime() + 2 * HOUR) : null,
        createdBy: input.by,
      })
      .returning({ id: meets.id, endsAt: meets.endsAt });
    if (input.custom?.length)
      await db
        .insert(meetCustomAudience)
        .values(input.custom.map((memberId) => ({ meetId: m!.id, memberId })));
    return m!;
  }

  // Deterministic "random" durations for online meets, so re-seeding gives the same numbers.
  let lcg = 7;
  const minutesBetween = (lo: number, hi: number) => () => {
    lcg = (lcg * 9301 + 49297) % 233280;
    return lo + Math.floor((lcg / 233280) * (hi - lo));
  };

  /** Everyone in `expected` gets a record, present unless `marks` says otherwise. Marks may add extras. */
  async function record(
    m: SeededMeet,
    expected: string[],
    marks: Record<string, Mark>,
    source: "manual" | "text_import" | "meet_report",
    opts: { by?: string; importId?: string; minutes?: () => number } = {},
  ) {
    const byId = new Map<string, Mark>(expected.map((memberId) => [memberId, { status: "present" }]));
    for (const [key, mark] of Object.entries(marks)) byId.set(id(key), { ...byId.get(id(key)), ...mark });
    await db.insert(attendanceRecords).values(
      [...byId].map(([memberId, mark]) => {
        const ex = mark.excuse;
        const submitted = ex ? new Date(m.endsAt.getTime() + 20 * HOUR) : null;
        const reviewed = ex && ex.status !== "pending" && submitted;
        return {
          meetId: m.id,
          memberId,
          status: mark.status,
          source,
          expected: mark.expected ?? true,
          durationMinutes:
            mark.minutes ?? (mark.status === "present" && opts.minutes ? opts.minutes() : null),
          excuseStatus: ex?.status ?? ("none" as const),
          excuseReason: ex?.reason ?? null,
          excuseCategory: ex?.category ?? null,
          excuseSubmittedAt: submitted,
          excuseReviewedBy: reviewed ? id(ex.reviewer ?? "meher") : null,
          excuseReviewedAt: reviewed ? new Date(submitted.getTime() + 26 * HOUR) : null,
          excuseReviewNote: ex?.note ?? null,
          importId: opts.importId ?? null,
          markedBy: opts.by ?? meher,
        };
      }),
    );
  }

  /* ---------- Past ---------- */

  const orientation = await meet({
    title: "GBM #1: Orientation",
    type: "gbm",
    mode: "offline",
    location: "LT-1",
    startsAt: ist(-110, "17:30"),
    minutes: 90,
    audience: { kind: "all" },
    by: farhan,
    description: "What AIMS does, how projects and workshops work, and who to ping for what. Snacks after.",
  });
  await record(
    orientation,
    everyone,
    {
      shruti: {
        status: "absent",
        excuse: {
          status: "accepted",
          reason: "Lab viva got moved to the same slot.",
          category: "academic",
          reviewer: "farhan",
        },
      },
      mira: { status: "absent" },
    },
    "manual",
    { by: farhan },
  );

  const ideas = await meet({
    title: "GBM #2: Project ideas",
    type: "gbm",
    mode: "offline",
    location: "LT-1",
    startsAt: ist(-75, "17:30"),
    minutes: 75,
    audience: { kind: "all" },
    by: farhan,
    description: "Bring an idea, or come hear the others. Teams form at the project fair.",
  });
  await record(
    ideas,
    everyone,
    { rohan: { status: "absent" }, omar: { status: "absent" }, isha: { status: "absent" } },
    "manual",
    { by: meher },
  );

  const python = await meet({
    title: "Workshop: Python for ML, part 1",
    type: "workshop",
    mode: "hybrid",
    location: "SPS-12",
    link: true,
    startsAt: ist(-45, "16:00"),
    minutes: 120,
    audience: { kind: "years", years: [1] },
    by: id("pooja"),
    description: "NumPy, pandas and a first model in scikit-learn. Bring a laptop with Python 3.12.",
  });
  await record(
    python,
    studying(1),
    {
      kunal: {
        status: "absent",
        excuse: {
          status: "accepted",
          reason: "Mid-sem exam rescheduled to that afternoon.",
          category: "clash",
        },
      },
      pooja: { status: "present", expected: false }, // ran the workshop: an extra, outside her stats
    },
    "manual",
    { by: meher },
  );

  const fair = await meet({
    title: "GBM #3: Project fair",
    type: "gbm",
    mode: "offline",
    location: "LT-2",
    startsAt: ist(-26, "17:30"),
    minutes: 90,
    audience: { kind: "all" },
    by: farhan,
    description: "Every project team pitches in three minutes. Sign up for the ones you like.",
  });
  await record(
    fair,
    everyone,
    {
      rohan: {
        status: "absent",
        excuse: {
          status: "rejected",
          reason: "Overslept after a late lab.",
          category: "personal",
          note: "GBMs go out a week ahead. The recording is in the links.",
          reviewer: "farhan",
        },
      },
      zoya: {
        status: "absent",
        excuse: { status: "accepted", reason: "Fever, stayed in the hostel.", category: "health" },
      },
      vikram: { status: "absent" },
    },
    "manual",
    { by: meher },
  );
  await db.insert(meetMinutes).values({
    meetId: fair.id,
    updatedBy: farhan,
    bodyMd: [
      "## Project fair",
      "- Nine teams pitched; 31 people signed up for at least one project.",
      "- The mess menu bot and drone vision teams got the most sign-ups.",
      "",
      "## Decisions",
      "- Project check-ins move to Fridays, 6 pm.",
      "- Every team posts a one-line update on its project page each Friday.",
      "",
      "## Action items",
      "- Pooja: share the beginner-friendly project list by Monday.",
      "- Vikram: set up the shared GPU queue.",
    ].join("\n"),
  });
  await db.insert(meetDocuments).values([
    {
      meetId: fair.id,
      title: "Project fair slides",
      url: "https://docs.google.com/presentation/d/aims-project-fair",
      kind: "slides",
      createdBy: farhan,
    },
    {
      meetId: fair.id,
      title: "Recording",
      url: "https://drive.google.com/file/d/aims-gbm3-recording",
      kind: "recording",
      createdBy: meher,
    },
  ]);

  const budget = await meet({
    title: "Council sync: semester budget",
    type: "council",
    mode: "online",
    link: true,
    startsAt: ist(-19, "21:00"),
    minutes: 60,
    audience: { kind: "tiers", tiers: ["council"] },
    by: id("ananya"),
  });
  await record(
    budget,
    studying(3),
    {
      mira: {
        status: "absent",
        excuse: {
          status: "pending",
          reason: "Family function out of town that weekend.",
          category: "personal",
        },
      },
      riya: { status: "present", expected: false, minutes: 48 }, // honorable sat in
    },
    "meet_report",
    { by: id("ananya"), minutes: minutesBetween(41, 60) },
  );
  await db.insert(meetMinutes).values({
    meetId: budget.id,
    updatedBy: id("ananya"),
    bodyMd: [
      "## Budget",
      "- The hackathon gets 60% of this semester's budget, workshops 25%, socials the rest.",
      "- Mira gets two quotes for GPU credits before we commit.",
      "",
      "## Decisions",
      "- No paid swag this semester. Stickers only.",
    ].join("\n"),
  });

  await meet({
    title: "Reading group: Attention is all you need",
    type: "other",
    mode: "offline",
    location: "Library seminar room",
    startsAt: ist(-9, "18:00"),
    minutes: 60,
    audience: { kind: "custom" },
    custom: [id("aman"), id("zoya"), id("lavanya"), id("ishaan"), id("kabir")],
    by: id("lavanya"),
    status: "cancelled",
  });

  // Project-team meets, if the projects seed made a team.
  const projectId = Object.values(projects)[0];
  if (projectId) {
    const team = (
      await db
        .select({ id: projectMembers.memberId })
        .from(projectMembers)
        .where(and(eq(projectMembers.projectId, projectId), isNull(projectMembers.leftAt)))
    ).map((t) => t.id);
    const lead = team[0];
    if (lead) {
      const sprint = await meet({
        title: "Project sync: sprint review",
        type: "project_meet",
        mode: "online",
        link: true,
        startsAt: ist(-7, "20:00"),
        minutes: 45,
        audience: { kind: "project", projectId },
        projectId,
        by: lead,
      });
      await record(
        sprint,
        team.filter((m) => m !== nia),
        {},
        "manual",
        { by: lead },
      );
      await meet({
        title: "Project sync: demo prep",
        type: "project_meet",
        mode: "online",
        link: true,
        startsAt: ist(5, "20:00"),
        minutes: 45,
        audience: { kind: "project", projectId },
        projectId,
        by: lead,
      });
    }
  }

  // The roster the importer sees, for the two seeded imports below.
  const people = await db
    .select({ id: members.id, name: members.name, rollNo: members.rollNo })
    .from(members)
    .where(inArray(members.id, cast.all));
  const emails = await db
    .select({ memberId: memberEmails.memberId, email: memberEmails.email })
    .from(memberEmails)
    .where(inArray(memberEmails.memberId, cast.all));
  const rosterFor = (expected: string[]) =>
    buildRoster(
      people.map((p): RosterMember => ({
        id: p.id,
        name: p.name,
        rollNo: p.rollNo,
        emails: emails.filter((e) => e.memberId === p.id).map((e) => e.email),
        aliases: [],
        inAudience: expected.includes(p.id),
      })),
    );
  const parseOpts = { rollNoPattern: DEFAULT_SETTINGS.rollNoPattern };

  // An online workshop recorded from a pasted list (committed: it shows in the import history).
  const pytorch = await meet({
    title: "Workshop: Intro to PyTorch",
    type: "workshop",
    mode: "online",
    link: true,
    startsAt: ist(-4, "18:00"),
    minutes: 90,
    audience: { kind: "years", years: [1, 2] },
    by: id("aman"),
    description:
      "Tensors, autograd and a training loop you write yourself. The Colab link goes out an hour before.",
  });
  const pytorchExpected = studying(1, 2);
  const missed = new Set(["arjun", "sara", "kunal", "shruti"].map(id));
  const formats = [
    (p: (typeof people)[number], i: number) => `${i + 1}. ${p.name}`,
    (p: (typeof people)[number]) => `${p.name.toLowerCase()} (present)`,
    (p: (typeof people)[number]) => `${p.name}  ${p.rollNo ?? ""}`,
    (p: (typeof people)[number]) => `• ${p.name} ✓`,
  ];
  const paste = [
    "Attendance - Intro to PyTorch",
    "",
    ...people
      .filter((p) => pytorchExpected.includes(p.id) && !missed.has(p.id))
      .map((p, i) => formats[i % formats.length]!(p, i)),
    "Lavanya Pillai (Host)",
    "",
    "Total: 14",
  ].join("\n");
  const [pytorchImport] = await db
    .insert(attendanceImports)
    .values({
      meetId: pytorch.id,
      source: "text",
      rawText: paste,
      parsed: buildDraft(parseFreeText(paste, parseOpts), rosterFor(pytorchExpected), {
        parser: "freeText",
        thresholdMinutes: null,
      }),
      status: "committed",
      createdBy: meher,
      committedBy: meher,
      committedAt: new Date(pytorch.endsAt.getTime() + 2 * HOUR),
    })
    .returning({ id: attendanceImports.id });
  await record(
    pytorch,
    pytorchExpected,
    {
      arjun: { status: "absent" }, // no reason yet: Home nudges him while the window is open
      sara: {
        status: "absent",
        excuse: {
          status: "pending",
          reason: "Had a quiz the next morning and needed the evening.",
          category: "academic",
        },
      },
      kunal: { status: "absent" },
      shruti: { status: "absent" },
      lavanya: { status: "present", expected: false }, // taught it
    },
    "text_import",
    { by: meher, importId: pytorchImport!.id },
  );

  // Yesterday's 2nd-year meet: not finalised, with a pasted list waiting for review (fuzzy matches,
  // an email, a guest nobody knows, an ambiguous first name, and a council member as an extra).
  const allocation = await meet({
    title: "Year meet: 2nd year project allocation",
    type: "year_meet",
    mode: "offline",
    location: "Council room",
    startsAt: ist(-1, "17:00"),
    minutes: 60,
    audience: { kind: "years", years: [2] },
    by: farhan,
    status: "scheduled",
  });
  const draftText = [
    "Attendance: 2nd year meet",
    "Dev Khanna",
    "neel joshi",
    "Pooja R.",
    "Vikram",
    "Isha",
    "aman.gupta@example.com",
    "Shruti",
    "Ritesh (guest)",
    "Farhan Ali (Host)",
  ].join("\n");
  await db.insert(attendanceImports).values({
    meetId: allocation.id,
    source: "text",
    rawText: draftText,
    parsed: buildDraft(parseFreeText(draftText, parseOpts), rosterFor(studying(2)), {
      parser: "freeText",
      thresholdMinutes: null,
    }),
    createdBy: meher,
  });

  // A name learned from an earlier import: "dev k" is Dev Khanna.
  await db
    .insert(memberAliases)
    .values({ memberId: id("dev"), alias: "dev k", source: "attendance_import", createdBy: meher })
    .onConflictDoNothing();

  /* ---------- Upcoming ---------- */

  await meet({
    title: "Council sync: hackathon logistics",
    type: "council",
    mode: "online",
    link: true,
    startsAt: ist(1, "21:00"),
    minutes: 60,
    audience: { kind: "tiers", tiers: ["council"] },
    by: id("siddharth"),
  });
  await meet({
    title: "GBM #4: Mid-year review",
    type: "gbm",
    mode: "offline",
    location: "LT-1",
    startsAt: ist(3, "17:30"),
    minutes: 90,
    audience: { kind: "all" },
    by: farhan,
    description:
      "What shipped this semester, what didn't, and the plan for the hackathon. Every project gets two minutes.",
  });
  await meet({
    title: "Workshop: Transformers from scratch",
    type: "workshop",
    mode: "hybrid",
    location: "SPS-12",
    link: true,
    startsAt: ist(6, "16:00"),
    minutes: 120,
    audience: { kind: "years", years: [1] },
    by: id("aman"),
    description: "Build a tiny GPT in a notebook. You'll want the PyTorch workshop under your belt.",
  });
  await meet({
    title: "Kaggle night",
    type: "other",
    mode: "offline",
    location: "Computer centre, lab 3",
    startsAt: ist(9, "20:00"),
    minutes: 180,
    audience: { kind: "custom" },
    custom: [id("dev"), id("aditi"), id("neel"), id("aman"), id("shruti")],
    countsTowardStats: false,
    by: id("dev"),
    description: "Pizza and a playground competition. Doesn't count toward attendance.",
  });

  // "Showed Up" milestones the seeded history has earned: the app's rule, lifetime presents [D-028].
  const records = await db
    .select({ memberId: attendanceRecords.memberId, status: attendanceRecords.status })
    .from(attendanceRecords);
  const presents = new Map<string, number>();
  for (const r of records)
    if (r.status === "present") presents.set(r.memberId, (presents.get(r.memberId) ?? 0) + 1);
  const awards = [...presents].flatMap(([memberId, n]) =>
    [5, 10, 25, 50]
      .filter((level) => n >= level)
      .map((level) => ({ memberId, badgeKey: "showed_up", level })),
  );
  if (awards.length) await db.insert(memberBadges).values(awards).onConflictDoNothing();

  const total = await db.select({ id: meets.id }).from(meets);
  console.log(
    `  ${total.length} meets, ${records.length} attendance records, ${awards.length} Showed Up badges`,
  );
}
