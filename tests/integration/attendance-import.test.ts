import { and, count, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  commitImport,
  commitMigrationImport,
  discardImport,
  setAttendance,
  setImportOverwrite,
  startImport,
  startMigrationImport,
  updateImportRows,
} from "@/server/actions/attendance";
import { getImportReview, type ImportReview } from "@/server/data/attendance";
import { db } from "@/server/db";
import {
  attendanceImports,
  attendanceRecords,
  auditLog,
  meetCustomAudience,
  meets,
  memberAliases,
  members,
  notifications,
} from "@/server/db/schema";
import { createTestDb } from "../helpers/db";
import { createCast, createMember, NOW, viewerFor, type Cast } from "../helpers/factories";
import { actAs } from "../helpers/state";

/**
 * The attendance import pipeline end to end (docs/modules/02 §3): paste → parse → match → review →
 * commit, on a deliberately messy 60-name list. Nothing the parser or matcher can't place is ever
 * dropped silently: it is either recorded, in "needs you", or listed as ignored with a reason.
 */

let t: Awaited<ReturnType<typeof createTestDb>>;
let cast: Cast;

const NAMES = [
  "Aarav Sharma",
  "Vivaan Gupta",
  "Aditya Verma",
  "Vihaan Singh",
  "Arjun Mehta",
  "Sai Krishnan",
  "Reyansh Kapoor",
  "Krishna Iyer",
  "Ishaan Chopra",
  "Shaurya Joshi",
  "Atharv Kulkarni",
  "Ayaan Qureshi",
  "Dhruv Malhotra",
  "Kabir Bhatia",
  "Ritvik Rao",
  "Aryan Saxena",
  "Ansh Agarwal",
  "Rudra Pandey",
  "Advik Menon",
  "Pranav Desai",
  "Ananya Reddy",
  "Diya Patel",
  "Saanvi Nair",
  "Aadhya Pillai",
  "Pari Bansal",
  "Anika Sinha",
  "Navya Chauhan",
  "Myra Dutta",
  "Sara Thomas",
  "Kiara Ghosh",
  "Aanya Mishra",
  "Avni Tiwari",
  "Riya Banerjee",
  "Ira Mukherjee",
  "Prisha Jain",
  "Tara Krishnan",
  "Mahika Arora",
  "Siya Goyal",
  "Kavya Hegde",
  "Meera Shetty",
  "Zara Khan",
  "Nitya Bhatt",
  "Aditi Kamath",
  "Shreya Naidu",
  "Tanvi Bose",
  "Neha Chatterjee",
  "Pooja Yadav",
  "Rhea D'Souza",
  "Nikhil Varma",
  "Rohan Kohli",
  "Karan Sethi",
  "Yash Thakur",
  "Harsh Vardhan",
  "Manav Gill",
  "Om Prakash Sahu",
  "Devansh Grover",
  "Laksh Ahuja",
  "Parth Bhardwaj",
  "Arnav Chawla",
  "Veer Rathore",
  "Samar Kaul",
  "Ishita Rawat",
  "Mehul Batra",
  "Jai Malhotra",
] as const;
const emailOf = (name: string) => `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`;
const rollOf = (i: number) => `2K26/CO/${101 + i}`;

/**
 * 60 people as a class rep would paste them: headings, numbering, bullets, ticks, typos, case
 * changes, roll numbers in odd spacing, bare emails, two names per line, a duplicate, a guest, a
 * stranger and a chat message. Line numbers matter: the assertions below refer to them.
 */
const MESSY_LIST = `Attendance – Workshop: Intro to ML (28 Dec)
S.No.   Name   Roll No.

1. Aarav Shrama
2) Vivan Gupta
3. ADITYA VERMA
4 - Vihaan Singh ✓
5. Arjun Mehta (present)
6. Sai Krishnan - P
7. reyansh kapoor
8. Krishana Iyer
9. 2K26/CO/109
10. Shaurya Joshii
• Atharv Kulkarni
• Ayaan Qureshi <ayaan.qureshi@example.com>
• dhruv.malhotra@example.com
• Kabir Bhatia
- Ritvik Rao 2K26/CO/115
- Aryan Saxena
- 2k26/co/117
- Rudra Pandey
Advik Menon, Pranav Desai
Ananya Reddy | present
Diya Patel
Saanvi Nair; Aadhya Pillai
Pari Bansal
Anika Sinhaa
Navya Chauhan
Myra Duta
Sara Thomas
Kiara Ghosh
AANYA.MISHRA@EXAMPLE.COM
Avni Tiwari
Riya Banerjee
Ira Mukherjee
Prisha Jain
Tara Krishnan
Mahika Arora
Siya Goyal
Kavya Hegde
Meera Shetty
Zara Khan
Nitya Bhatt
Aditi Kamath
Shreya Naidu
Tanvi Bose
Neha Chatterjee
Pooja Yadav
Rhea D'Souza
Nikhil Varma
Rohan Kohli
Karan Sethi
Yash Thakur
Harsh Vardhan
Manav Gill
Om Prakash Sahu
Devansh Grover
Laksh Ahuja
diya patel
Parth Bhardwaj  2K26 / CO / 158
Meher Gill
Mohit Agnihotri
Tushar Wadhwa (guest)
pls mark me present too
-----
Total: 60`;

const people: Record<string, string> = {};
let workshopId: string;

function form(fields: Record<string, string | File>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

async function as(who: { id: string }) {
  actAs(await viewerFor(who.id));
}

let meetCount = 0;
async function insertMeet(p: Partial<typeof meets.$inferInsert> = {}) {
  const startsAt = p.startsAt ?? new Date("2026-12-28T12:30:00Z"); // 6 pm IST, two days before NOW
  const [m] = await db
    .insert(meets)
    .values({
      title: `Meet ${++meetCount}`,
      type: "workshop",
      mode: "offline",
      startsAt,
      endsAt: new Date(startsAt.getTime() + 90 * 60_000),
      audience: { kind: "years", years: [1] },
      createdBy: cast.council.id,
      ...p,
    })
    .returning();
  return m!;
}

async function review(importId: string): Promise<ImportReview> {
  const r = await getImportReview(await viewerFor(cast.attendanceManager.id), importId, NOW);
  if (!r) throw new Error("no review");
  return r;
}

const recordsFor = (meetId: string) =>
  db.select().from(attendanceRecords).where(eq(attendanceRecords.meetId, meetId));

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  t = await createTestDb();
  cast = await createCast();
  for (const [i, name] of NAMES.entries()) {
    const m = await createMember({ name, tier: "member", email: emailOf(name), rollNo: rollOf(i) });
    people[name] = m.id;
  }
  // Everyone was on the roster before December (the expected audience is people who'd joined by the meet).
  await db.update(members).set({ createdAt: new Date("2026-08-01T00:00:00Z") });
  workshopId = (await insertMeet({ title: "Workshop: Intro to ML" })).id;
});
afterAll(async () => {
  vi.useRealTimers();
  await t.close();
});

describe("the 60-name messy list (docs/modules/02 §3, acceptance)", () => {
  let importId: string;

  it("an attendance manager (a 1st year with the role) can start an import; a 1st year can't", async () => {
    await as(cast.firstYear);
    const denied = await startImport(form({ meetId: workshopId, text: MESSY_LIST }));
    expect(!denied.ok && denied.error).toMatchObject({
      code: "forbidden",
      message: "Only attendance managers and council can record attendance.",
    });

    await as(cast.attendanceManager);
    const res = await startImport(form({ meetId: workshopId, text: MESSY_LIST }));
    if (!res.ok) throw new Error(res.error.message);
    importId = res.data.importId;
    // Nothing is written until the reviewer commits.
    expect(await recordsFor(workshopId)).toHaveLength(0);
  });

  it("accounts for every line: recorded, needs you, or ignored with a reason", async () => {
    const r = await review(importId);
    const lines = MESSY_LIST.split("\n");
    const nonBlank = lines.flatMap((l, i) => (l.trim() ? [i + 1] : []));
    const seen = new Set(
      [...r.matched, ...r.attention, ...r.ignoredRows]
        .map((row) => row.line)
        .concat(r.ignoredLines.map((l) => l.line)),
    );
    expect([...seen].sort((a, b) => a - b)).toEqual(nonBlank);
    expect(r.ignoredLines.map((l) => [l.line, l.reason])).toEqual([
      [1, "Looks like a heading"],
      [2, "Looks like a heading"],
      [65, "No name, email or roll number found"],
      [66, "Looks like a heading"],
    ]);
    // 61 list lines → 63 candidate rows (two lines hold two names each): 60 people, a duplicate included, and 3 strangers.
    expect(r.matched.length + r.attention.length).toBe(63);
  });

  it("matches typos, roll numbers, emails and odd formatting, and flags fuzzy matches", async () => {
    const r = await review(importId);
    const byLine = (line: number, nth = 0) => r.matched.filter((m) => m.line === line)[nth];
    const memberAt = (line: number, nth = 0) => byLine(line, nth)?.member?.id;
    // Typos: auto-matched but flagged "fuzzy" so the reviewer can glance at them.
    for (const [line, name] of [
      [4, "Aarav Sharma"],
      [5, "Vivaan Gupta"],
      [11, "Krishna Iyer"],
      [13, "Shaurya Joshi"],
      [27, "Anika Sinha"],
      [29, "Myra Dutta"],
    ] as const) {
      expect(byLine(line)).toMatchObject({ method: "fuzzy" });
      expect(memberAt(line)).toBe(people[name]);
    }
    expect(byLine(12)).toMatchObject({ method: "roll", member: { id: people["Ishaan Chopra"] } });
    expect(byLine(20)).toMatchObject({ method: "roll", member: { id: people["Ansh Agarwal"] } });
    expect(byLine(60)).toMatchObject({ method: "roll", member: { id: people["Parth Bhardwaj"] } });
    expect(byLine(15)).toMatchObject({ method: "email", member: { id: people["Ayaan Qureshi"] } });
    expect(byLine(32)).toMatchObject({ method: "email", member: { id: people["Aanya Mishra"] } });
    expect(byLine(6)).toMatchObject({ method: "name", member: { id: people["Aditya Verma"] } });
    expect([memberAt(22, 0), memberAt(22, 1)]).toEqual([people["Advik Menon"], people["Pranav Desai"]]);
    expect([memberAt(25, 0), memberAt(25, 1)]).toEqual([people["Saanvi Nair"], people["Aadhya Pillai"]]);
    // "Arjun Mehta" is not cast's Arjun Nair; "Zara Khan" is not Sara Khan.
    expect(memberAt(8)).toBe(people["Arjun Mehta"]);
    expect(memberAt(42)).toBe(people["Zara Khan"]);
    // The same person twice is merged, keeping one record.
    expect(byLine(59)).toMatchObject({ state: "merged", member: { id: people["Diya Patel"] } });
  });

  it("puts strangers in 'needs you' and won't commit until each is resolved", async () => {
    const r = await review(importId);
    expect(r.attention.map((a) => [a.key, a.attention])).toEqual([
      ["L62", expect.stringMatching(/unmatched|ambiguous/)],
      ["L63", expect.stringMatching(/unmatched|ambiguous/)],
      ["L64", expect.stringMatching(/unmatched|ambiguous/)],
    ]);
    expect(r.attention[1]?.name).toBe("Tushar Wadhwa"); // "(guest)" is stripped
    expect(r.summary.needYou).toBe(3);
    // Expected but not on the list: absent. The 1st years in the cast weren't there either.
    expect(r.absentees.map((p) => p.name)).toEqual([
      "Arjun Nair",
      "Arnav Chawla",
      "Ishita Rawat",
      "Jai Malhotra",
      "Mehul Batra",
      "Samar Kaul",
      "Sara Khan",
      "Veer Rathore",
    ]);

    await as(cast.attendanceManager);
    const blocked = await commitImport({ importId });
    expect(!blocked.ok && blocked.error.message).toBe("3 rows still need you before this can be committed.");
    expect(await recordsFor(workshopId)).toHaveLength(0);
  });

  it("commits once resolved: one record per person, absentees, aliases, audit and nudges", async () => {
    await as(cast.attendanceManager);
    // "Mohit Agnihotri" is Veer's Meet account name; remember it. The guest and the chat line are ignored.
    const upd = await updateImportRows({
      importId,
      updates: [
        { key: "L62", decision: { kind: "member", memberId: people["Veer Rathore"]!, remember: true } },
        { key: "L63", decision: { kind: "ignore" } },
        { key: "L64", decision: { kind: "ignore" } },
      ],
    });
    expect(upd.ok).toBe(true);
    const r = await review(importId);
    expect(r.summary).toEqual({ present: 60, absent: 7, needYou: 0 });

    const res = await commitImport({ importId });
    if (!res.ok) throw new Error(res.error.message);
    expect(res.data).toMatchObject({ present: 60, absent: 7, aliases: 1 });

    const recs = await recordsFor(workshopId);
    expect(recs).toHaveLength(67);
    expect(new Set(recs.map((x) => x.memberId)).size).toBe(67);
    expect(
      recs
        .filter((x) => x.status === "absent")
        .map((x) => x.memberId)
        .sort(),
    ).toEqual(
      [
        cast.firstYear.id,
        cast.firstYear2.id,
        ...["Arnav Chawla", "Ishita Rawat", "Jai Malhotra", "Mehul Batra", "Samar Kaul"].map(
          (n) => people[n]!,
        ),
      ].sort(),
    );
    expect(
      recs.every(
        (x) =>
          x.source === "text_import" && x.importId === importId && x.markedBy === cast.attendanceManager.id,
      ),
    ).toBe(true);

    const [meet] = await db.select().from(meets).where(eq(meets.id, workshopId));
    expect(meet).toMatchObject({ status: "completed" });
    expect(meet!.finalizedAt).toEqual(NOW);
    const [alias] = await db.select().from(memberAliases).where(eq(memberAliases.alias, "mohit agnihotri"));
    expect(alias?.memberId).toBe(people["Veer Rathore"]);

    // Every record change is audited: who changed whose record, from what to what.
    const audits = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "attendance.create"), eq(auditLog.entityType, "attendance_record")));
    expect(audits).toHaveLength(67);
    expect(audits.every((a) => a.actorMemberId === cast.attendanceManager.id)).toBe(true);

    // Absentees are nudged while the 7-day window is open (the meet ended two days ago).
    const nudges = await db.select().from(notifications).where(eq(notifications.type, "attendance.absent"));
    expect(nudges).toHaveLength(7);
    expect(nudges[0]).toMatchObject({
      title: "Missed Workshop: Intro to ML? Tell us why.",
      link: `/meets/${workshopId}`,
    });
  });

  it("a second import of the same list creates no duplicates and changes nothing", async () => {
    await as(cast.attendanceManager);
    const again = await startImport(form({ meetId: workshopId, text: MESSY_LIST }));
    if (!again.ok) throw new Error(again.error.message);
    const r = await review(again.data.importId);
    // The remembered alias now matches instantly; only the guest and the chat line need a decision.
    expect(r.matched.find((m) => m.line === 62)).toMatchObject({
      method: "alias",
      member: { id: people["Veer Rathore"] },
    });
    expect(r.attention.map((a) => a.key)).toEqual(["L63", "L64"]);
    expect(r.changes).toEqual([]);
    await updateImportRows({
      importId: again.data.importId,
      updates: ["L63", "L64"].map((key) => ({ key, decision: { kind: "ignore" as const } })),
    });
    const res = await commitImport({ importId: again.data.importId });
    expect(res.ok).toBe(true);

    expect(await recordsFor(workshopId)).toHaveLength(67);
    const [audits] = await db
      .select({ n: count() })
      .from(auditLog)
      .where(eq(auditLog.entityType, "attendance_record"));
    expect(audits?.n).toBe(67);
    const [nudges] = await db
      .select({ n: count() })
      .from(notifications)
      .where(eq(notifications.type, "attendance.absent"));
    expect(nudges?.n).toBe(7);
  });
});

describe("re-imports and manual edits (docs/modules/02 §3.3)", () => {
  it("never silently overwrites a manual edit; overwrites when the reviewer says so", async () => {
    const meet = await insertMeet({ title: "Workshop: Git basics" });
    await as(cast.attendanceManager);
    // Arjun told the manager he left after five minutes: marked absent by hand.
    expect(
      (await setAttendance({ meetId: meet.id, marks: [{ memberId: cast.firstYear.id, status: "absent" }] }))
        .ok,
    ).toBe(true);
    const start = await startImport(form({ meetId: meet.id, text: "Arjun Nair\nSara Khan\nMeher Gill" }));
    if (!start.ok) throw new Error(start.error.message);
    const r = await review(start.data.importId);
    expect(r.changes).toEqual([
      {
        member: expect.objectContaining({ id: cast.firstYear.id }),
        from: "absent",
        to: "present",
        manual: true,
        apply: false,
      },
    ]);
    expect((await commitImport({ importId: start.data.importId })).ok).toBe(true);
    const kept = await db
      .select()
      .from(attendanceRecords)
      .where(and(eq(attendanceRecords.meetId, meet.id), eq(attendanceRecords.memberId, cast.firstYear.id)));
    expect(kept[0]).toMatchObject({ status: "absent", source: "manual" });

    const redo = await startImport(form({ meetId: meet.id, text: "Arjun Nair\nSara Khan\nMeher Gill" }));
    if (!redo.ok) throw new Error(redo.error.message);
    expect(
      (
        await setImportOverwrite({
          importId: redo.data.importId,
          memberIds: [cast.firstYear.id],
          overwrite: true,
        })
      ).ok,
    ).toBe(true);
    expect((await review(redo.data.importId)).changes[0]).toMatchObject({ manual: true, apply: true });
    expect((await commitImport({ importId: redo.data.importId })).ok).toBe(true);
    const flipped = await db
      .select()
      .from(attendanceRecords)
      .where(and(eq(attendanceRecords.meetId, meet.id), eq(attendanceRecords.memberId, cast.firstYear.id)));
    expect(flipped[0]).toMatchObject({ status: "present", source: "text_import" });
    const [audit] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "attendance.update"), eq(auditLog.entityId, flipped[0]!.id)));
    expect(audit).toMatchObject({
      before: { status: "absent" },
      after: { status: "present", source: "text_import" },
    });
  });

  it("starting again replaces the open draft; a discarded or committed draft can't be touched", async () => {
    const meet = await insertMeet({ title: "Workshop: Linear algebra" });
    await as(cast.attendanceManager);
    const first = await startImport(form({ meetId: meet.id, text: "Arjun Nair" }));
    const second = await startImport(form({ meetId: meet.id, text: "Sara Khan" }));
    if (!first.ok || !second.ok) throw new Error("start failed");
    const [old] = await db
      .select()
      .from(attendanceImports)
      .where(eq(attendanceImports.id, first.data.importId));
    expect(old?.status).toBe("discarded");
    const stale = await commitImport({ importId: first.data.importId });
    expect(!stale.ok && stale.error).toMatchObject({
      code: "conflict",
      message: "This import was discarded.",
    });
    expect((await discardImport({ importId: second.data.importId })).ok).toBe(true);
  });

  it("explains empty or unusable input", async () => {
    const meet = await insertMeet({ title: "Workshop: Empty" });
    await as(cast.attendanceManager);
    const none = await startImport(form({ meetId: meet.id, text: "Attendance\n-----\nTotal: 0" }));
    expect(!none.ok && none.error.message).toBe(
      "We couldn't find any names in that. Check the text and try again.",
    );
    const blank = await startImport(form({ meetId: meet.id, text: "   " }));
    expect(!blank.ok && blank.error.message).toBe("Paste the names or upload the PDF first.");
    const notPdf = await startImport(
      form({ meetId: meet.id, file: new File(["hello"], "list.docx", { type: "application/msword" }) }),
    );
    expect(!notPdf.ok && notPdf.error.message).toBe("Upload the PDF from the Meet attendance extension.");
  });

  it("a pasted Meet report on an online meet applies the threshold; borderline waits for a pick", async () => {
    const meet = await insertMeet({
      title: "Online: Kaggle walkthrough",
      mode: "online",
      presentThresholdMinutes: 40,
      audience: { kind: "custom" },
    });
    await db.insert(meetCustomAudience).values(
      [cast.firstYear, cast.firstYear2, cast.attendanceManager].map((m) => ({
        meetId: meet.id,
        memberId: m.id,
      })),
    );
    await as(cast.attendanceManager);
    const start = await startImport(
      form({ meetId: meet.id, text: "Arjun Nair 55 min\nSara Khan 25 min\nMeher Gill 8 min" }),
    );
    if (!start.ok) throw new Error(start.error.message);
    const r = await review(start.data.importId);
    expect(r.thresholdMinutes).toBe(40);
    expect(r.warnings).toEqual(["This looks like a Meet attendance report, so durations were read too."]);
    // 55 ≥ 40: present. 25 is between half the threshold and the threshold: borderline. 8: absent.
    expect(r.attention.map((a) => [a.name, a.attention, a.durationMinutes])).toEqual([
      ["Sara Khan", "borderline", 25],
    ]);
    expect(r.matched.find((m) => m.name === "Meher Gill")).toMatchObject({
      status: "absent",
      verdict: "short",
    });
    expect(r.summary).toEqual({ present: 1, absent: 1, needYou: 1 });

    await updateImportRows({
      importId: start.data.importId,
      updates: [{ key: r.attention[0]!.key, statusOverride: "present" }],
    });
    const res = await commitImport({ importId: start.data.importId });
    expect(res.ok && res.data).toMatchObject({ present: 2, absent: 1 });
    const recs = await recordsFor(meet.id);
    expect(recs.map((x) => [x.memberId, x.status, x.durationMinutes]).sort()).toEqual(
      [
        [cast.firstYear.id, "present", 55],
        [cast.firstYear2.id, "present", 25],
        [cast.attendanceManager.id, "absent", 8],
      ].sort(),
    );
  });
});

describe("past attendance migration (docs/modules/02 §6)", () => {
  const csv = () =>
    [
      "meet title,date,type,member email or roll no,status",
      `GBM #1,2026-09-05,gbm,${emailOf("Aarav Sharma")},present`,
      `GBM #1,2026-09-05,gbm,${rollOf(1)},absent`,
      `GBM #1,2026-09-05,gbm,${cast.council.email},present`,
      `Workshop: Python,2026-09-12,workshop,${emailOf("Diya Patel")},P`,
      "Workshop: Python,2026-09-12,workshop,nobody@example.com,present",
    ].join("\n");

  it("is tech admin only", async () => {
    await as(cast.council);
    const res = await startMigrationImport(form({ text: csv() }));
    expect(!res.ok && res.error).toMatchObject({
      code: "forbidden",
      message: "Only the tech admin can import past attendance.",
    });
  });

  it("creates completed historical meets with their records, and re-running creates nothing new", async () => {
    await as(cast.techAdmin);
    const start = await startMigrationImport(form({ text: csv() }));
    if (!start.ok) throw new Error(start.error.message);
    const r = await getImportReview(await viewerFor(cast.techAdmin.id), start.data.importId, NOW);
    expect(r?.groups.map((g) => [g.title, g.present, g.absent])).toEqual([
      ["GBM #1", 2, 1],
      ["Workshop: Python", 1, 0],
    ]);
    expect(r?.attention.map((a) => a.email)).toEqual(["nobody@example.com"]);
    const blocked = await commitMigrationImport({ importId: start.data.importId });
    expect(!blocked.ok && blocked.error.message).toBe("1 row still needs you first.");
    await updateImportRows({
      importId: start.data.importId,
      updates: [{ key: r!.attention[0]!.key, decision: { kind: "ignore" } }],
    });
    const res = await commitMigrationImport({ importId: start.data.importId });
    if (!res.ok) throw new Error(res.error.message);
    expect(res.data).toEqual({ meetsCreated: 2, records: 4 });

    const [gbm] = await db.select().from(meets).where(eq(meets.title, "GBM #1"));
    expect(gbm).toMatchObject({ status: "completed", type: "gbm", audience: { kind: "custom" } });
    expect(gbm!.startsAt.toISOString()).toBe("2026-09-05T06:30:00.000Z"); // noon IST
    expect(
      await db.select().from(meetCustomAudience).where(eq(meetCustomAudience.meetId, gbm!.id)),
    ).toHaveLength(3);
    expect((await recordsFor(gbm!.id)).every((x) => x.source === "migration")).toBe(true);
    const [audit] = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "attendance.migration_import"));
    expect(audit?.after).toEqual({ meets: 2, records: 4 });

    const rerun = await startMigrationImport(form({ text: csv() }));
    if (!rerun.ok) throw new Error(rerun.error.message);
    const rr = await getImportReview(await viewerFor(cast.techAdmin.id), rerun.data.importId, NOW);
    await updateImportRows({
      importId: rerun.data.importId,
      updates: [{ key: rr!.attention[0]!.key, decision: { kind: "ignore" } }],
    });
    const again = await commitMigrationImport({ importId: rerun.data.importId });
    expect(again.ok && again.data.meetsCreated).toBe(0);
    expect(await recordsFor(gbm!.id)).toHaveLength(3);
  });
});
