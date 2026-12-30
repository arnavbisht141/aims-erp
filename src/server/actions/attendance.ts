"use server";
import { and, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import {
  importIdSchema,
  markSchema,
  MAX_PDF_BYTES,
  meetIdSchema,
  overwriteSchema,
  reviewExcuseSchema,
  submitExcuseSchema,
  updateImportRowsSchema,
} from "@/features/meets/schemas";
import { formatDate } from "@/lib/dates";
import { assertCan, type Viewer } from "@/server/authz/access";
import { canSubmitExcuse } from "@/server/authz/policies";
import type { Tx } from "@/server/db";
import {
  attendanceImports,
  attendanceRecords,
  auditLog,
  meetCustomAudience,
  memberAliases,
  meets,
  members,
} from "@/server/db/schema";
import { canViewMeetById } from "@/server/data/meets";
import { loadSettings } from "@/server/data/settings";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { resolveExpectedAudience } from "@/server/services/attendance/audience";
import {
  awardAttendanceMilestones,
  existingRecords,
  nudgeAbsentees,
  writeAttendance,
} from "@/server/services/attendance/commit";
import {
  effectiveMember,
  presentThresholdMinutes,
  resolveDraft,
  resolveMigrationDraft,
  type DraftRow,
  type ImportDraft,
} from "@/server/services/attendance/draft";
import { extractPdfText } from "@/server/services/attendance/extract";
import { normaliseName } from "@/server/services/attendance/normalise";
import {
  looksLikeReport,
  parseAttendanceCsv,
  parseFreeText,
  parseMeetReport,
  parsePastedReport,
} from "@/server/services/attendance/parse";
import { buildDraft, buildMigrationDraft } from "@/server/services/attendance/pipeline";
import { loadRoster } from "@/server/services/attendance/roster";
import { audit } from "@/server/services/audit";
import { notify } from "@/server/services/notify";
import { action } from "./_action";

/* ---------- helpers ---------- */

async function loadMeetFor(tx: Tx, viewer: Viewer, meetId: string) {
  const [m] = await tx.select().from(meets).where(eq(meets.id, meetId)).limit(1);
  if (!m || !(await canViewMeetById(viewer, meetId, tx)))
    throw new NotFoundError("That meet doesn't exist anymore.");
  return m;
}

function assertRecorder(viewer: Viewer) {
  assertCan(viewer, "attendance.record", "Only attendance managers and council can record attendance.");
}

/** Lock the import row so two reviewers clicking at once can't lose each other's decisions. */
async function lockImport(tx: Tx, viewer: Viewer, importId: string) {
  const [imp] = await tx
    .select()
    .from(attendanceImports)
    .where(eq(attendanceImports.id, importId))
    .for("update")
    .limit(1);
  if (!imp) throw new NotFoundError("That import doesn't exist anymore.");
  if (imp.source === "csv_migration")
    assertCan(viewer, "data.import", "Only the tech admin can import past attendance.");
  else assertRecorder(viewer);
  if (imp.status !== "draft")
    throw new ConflictError(
      imp.status === "committed" ? "This import is already committed." : "This import was discarded.",
    );
  return { ...imp, draft: imp.parsed as ImportDraft };
}

const formDataField = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return v === null || (typeof v === "string" && !v.trim()) || (v instanceof File && v.size === 0) ? null : v;
};

const uploadSchema = z
  .instanceof(FormData, { message: "Paste the names or upload the PDF first." })
  .transform((fd) => ({
    meetId: formDataField(fd, "meetId"),
    text: formDataField(fd, "text"),
    file: formDataField(fd, "file"),
  }))
  .pipe(
    z
      .object({
        meetId: z.uuid().nullable(),
        text: z
          .string()
          .max(200_000, "That's a lot of text. Paste up to 200,000 characters at a time.")
          .nullable(),
        file: z
          .file()
          .max(MAX_PDF_BYTES, "That file is over 1 MB. Paste the names instead, or export a smaller one.")
          .nullable(),
      })
      .refine((v) => v.file || v.text, { message: "Paste the names or upload the PDF first." }),
  );

async function fileText(file: File, kind: "pdf" | "csv"): Promise<string> {
  if (kind === "csv") {
    if (!/\.(csv|txt)$/i.test(file.name) && !/csv|text/.test(file.type))
      throw new ValidationError("Upload a .csv file.");
    return file.text();
  }
  if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name))
    throw new ValidationError("Upload the PDF from the Meet attendance extension.");
  let text: string;
  try {
    text = await extractPdfText(new Uint8Array(await file.arrayBuffer()));
  } catch {
    throw new ValidationError("We couldn't read that PDF. Paste the names instead.");
  }
  if (!text.trim())
    throw new ValidationError(
      "That PDF has no text we can read (it may be a scan). Paste the names instead.",
    );
  return text;
}

/* ---------- Import: start → review → commit (docs/modules/02 §3) ---------- */

/** Steps 1–3: extract, parse, match. Saves a draft for review; writes no attendance yet. */
export const startImport = action(uploadSchema, async (input, { viewer, tx }) => {
  assertRecorder(viewer);
  if (!input.meetId) throw new ValidationError("Pick a meet first.");
  const meet = await loadMeetFor(tx, viewer, input.meetId);
  if (meet.status === "cancelled") throw new ConflictError("This meet was cancelled.");
  const settings = await loadSettings(tx);
  const pdf = input.file !== null;
  const text = input.file ? await fileText(input.file, "pdf") : (input.text ?? "");
  const opts = { rollNoPattern: settings.rollNoPattern };
  // One parser per source (§3.1); pasted text that is really a Meet report gets durations read too.
  const report = pdf || looksLikeReport(text);
  const parsed = pdf
    ? parseMeetReport(text, opts)
    : report
      ? parsePastedReport(text, opts)
      : parseFreeText(text, opts);
  if (parsed.rows.length === 0)
    throw new ValidationError("We couldn't find any names in that. Check the text and try again.");
  const expected = await resolveExpectedAudience(tx, meet, settings.rollover);
  const { roster } = await loadRoster(tx, expected);
  const draft = buildDraft(parsed, roster, {
    parser: report ? "meetReport" : "freeText",
    thresholdMinutes:
      meet.mode === "offline" ? null : presentThresholdMinutes(meet, settings.presentThreshold),
  });
  // One open draft per meet: starting again replaces the previous draft.
  await tx
    .update(attendanceImports)
    .set({ status: "discarded" })
    .where(and(eq(attendanceImports.meetId, meet.id), eq(attendanceImports.status, "draft")));
  const [imp] = await tx
    .insert(attendanceImports)
    .values({
      meetId: meet.id,
      source: pdf ? "meet_pdf" : "text",
      rawText: text,
      fileName: input.file?.name.slice(0, 200) ?? null,
      parsed: draft,
      createdBy: viewer.memberId,
    })
    .returning({ id: attendanceImports.id });
  return { importId: imp!.id, meetId: meet.id };
});

/** Reviewer decisions: pick a member, ignore a row, reset, or settle a borderline duration. */
export const updateImportRows = action(
  updateImportRowsSchema,
  async ({ importId, updates }, { viewer, tx }) => {
    const imp = await lockImport(tx, viewer, importId);
    const memberIds = [
      ...new Set(updates.flatMap((u) => (u.decision?.kind === "member" ? [u.decision.memberId] : []))),
    ];
    if (memberIds.length) {
      const found = await tx
        .select({ id: members.id })
        .from(members)
        .where(and(inArray(members.id, memberIds), ne(members.status, "inactive")));
      if (found.length !== memberIds.length) throw new ValidationError("That person isn't on the roster.");
    }
    const byKey = new Map(imp.draft.rows.map((r) => [r.key, r]));
    for (const u of updates) {
      const row = byKey.get(u.key);
      if (!row) throw new NotFoundError("That row isn't in this import anymore. Refresh and try again.");
      if (u.decision) row.decision = u.decision.kind === "reset" ? null : u.decision;
      if (u.statusOverride !== undefined) row.statusOverride = u.statusOverride;
    }
    await tx.update(attendanceImports).set({ parsed: imp.draft }).where(eq(attendanceImports.id, importId));
    return { importId };
  },
);

/** Re-imports never overwrite manual edits unless the reviewer says so per person (§3.3). */
export const setImportOverwrite = action(
  overwriteSchema,
  async ({ importId, memberIds, overwrite }, { viewer, tx }) => {
    const imp = await lockImport(tx, viewer, importId);
    const set = new Set(imp.draft.overwrite);
    for (const id of memberIds) {
      if (overwrite) set.add(id);
      else set.delete(id);
    }
    imp.draft.overwrite = [...set];
    await tx.update(attendanceImports).set({ parsed: imp.draft }).where(eq(attendanceImports.id, importId));
    return { importId };
  },
);

export const discardImport = action(importIdSchema, async ({ importId }, { viewer, tx }) => {
  const imp = await lockImport(tx, viewer, importId);
  await tx.update(attendanceImports).set({ status: "discarded" }).where(eq(attendanceImports.id, importId));
  return { importId, meetId: imp.meetId };
});

/** Remember confirmed names ("arnav b" → Arnav Bisht) so the next import matches them instantly. */
async function saveAliases(tx: Tx, viewer: Viewer, rows: DraftRow[]) {
  const aliases = new Map<string, string>();
  for (const r of rows) {
    if (r.decision?.kind !== "member" || !r.decision.remember || !r.name) continue;
    const alias = normaliseName(r.name);
    if (alias.length >= 2) aliases.set(alias, r.decision.memberId);
  }
  for (const [alias, memberId] of aliases) {
    await tx
      .insert(memberAliases)
      .values({ memberId, alias, source: "attendance_import", createdBy: viewer.memberId })
      .onConflictDoUpdate({ target: memberAliases.alias, set: { memberId, createdBy: viewer.memberId } });
  }
  return aliases.size;
}

/**
 * Step 5, one transaction: upsert records (never duplicates), expected-but-missing → absent, keep
 * manual edits unless overwritten, save aliases, audit every change, nudge absentees, finalise the
 * meet and award attendance milestones.
 */
export const commitImport = action(importIdSchema, async ({ importId }, { viewer, tx, now, afterCommit }) => {
  const imp = await lockImport(tx, viewer, importId);
  if (!imp.meetId || imp.source === "csv_migration")
    throw new ValidationError("Use the past-attendance import for CSV files.");
  const meet = await loadMeetFor(tx, viewer, imp.meetId);
  if (meet.status === "cancelled") throw new ConflictError("This meet was cancelled.");
  const settings = await loadSettings(tx);
  const [expected, existing] = await Promise.all([
    resolveExpectedAudience(tx, meet, settings.rollover),
    existingRecords(tx, meet.id),
  ]);
  const resolved = resolveDraft(imp.draft, { expected, existing });
  if (resolved.summary.needYou > 0) {
    throw new ValidationError(
      `${resolved.summary.needYou} ${resolved.summary.needYou === 1 ? "row still needs" : "rows still need"} you before this can be committed.`,
    );
  }
  const { newlyAbsent, newlyPresent } = await writeAttendance(tx, {
    meetId: meet.id,
    actorId: viewer.memberId,
    source: imp.source === "meet_pdf" ? "meet_report" : "text_import",
    importId: imp.id,
    writes: resolved.writes,
    existing,
  });
  const aliases = await saveAliases(tx, viewer, imp.draft.rows);
  await tx
    .update(meets)
    .set({ status: "completed", finalizedAt: meet.finalizedAt ?? now })
    .where(eq(meets.id, meet.id));
  await tx
    .update(attendanceImports)
    .set({ status: "committed", committedBy: viewer.memberId, committedAt: now })
    .where(eq(attendanceImports.id, imp.id));
  const expectedAbsent = newlyAbsent.filter((id) => expected.has(id));
  await nudgeAbsentees(
    tx,
    { meet, memberIds: expectedAbsent, actorId: viewer.memberId, now, windowDays: settings.excuseWindowDays },
    afterCommit,
  );
  await awardAttendanceMilestones(tx, newlyPresent, afterCommit);
  return { meetId: meet.id, present: resolved.summary.present, absent: resolved.summary.absent, aliases };
});

/* ---------- Manual marking (§3.4) ---------- */

/** Big toggles on a phone: present, absent, or back to unmarked (Undo). Every change is audited. */
export const setAttendance = action(markSchema, async ({ meetId, marks }, { viewer, tx, afterCommit }) => {
  assertRecorder(viewer);
  const meet = await loadMeetFor(tx, viewer, meetId);
  if (meet.status === "cancelled") throw new ConflictError("This meet was cancelled.");
  const settings = await loadSettings(tx);
  const [expected, existing] = await Promise.all([
    resolveExpectedAudience(tx, meet, settings.rollover),
    existingRecords(tx, meet.id),
  ]);
  const ids = [...new Set(marks.map((m) => m.memberId))];
  const found = await tx
    .select({ id: members.id })
    .from(members)
    .where(and(inArray(members.id, ids), ne(members.status, "inactive")));
  if (found.length !== ids.length) throw new ValidationError("Some of those people aren't on the roster.");

  const last = new Map(marks.map((m) => [m.memberId, m.status]));
  const writes = [...last]
    .filter(([, s]) => s !== "unmarked")
    .map(([memberId, s]) => ({
      memberId,
      status: s as "present" | "absent",
      durationMinutes: null,
      expected: expected.has(memberId),
    }));
  const { newlyPresent } = await writeAttendance(tx, {
    meetId,
    actorId: viewer.memberId,
    source: "manual",
    importId: null,
    writes,
    existing,
  });

  const cleared = [...last]
    .filter(([id, s]) => s === "unmarked" && existing.has(id))
    .map(([id]) => existing.get(id)!);
  if (cleared.length) {
    await tx.delete(attendanceRecords).where(
      inArray(
        attendanceRecords.id,
        cleared.map((r) => r.id),
      ),
    );
    await tx.insert(auditLog).values(
      cleared.map((r) => ({
        actorMemberId: viewer.memberId,
        action: "attendance.delete",
        entityType: "attendance_record",
        entityId: r.id,
        before: { meetId, memberId: r.memberId, status: r.status },
        after: null,
      })),
    );
  }
  await awardAttendanceMilestones(tx, newlyPresent, afterCommit);
  return { meetId, changed: writes.length + cleared.length };
});

/** "Done": everyone expected but unmarked becomes absent, absentees get the nudge, the meet completes. */
export const finalizeMeet = action(meetIdSchema, async ({ meetId }, { viewer, tx, now, afterCommit }) => {
  assertRecorder(viewer);
  const meet = await loadMeetFor(tx, viewer, meetId);
  if (meet.status === "cancelled") throw new ConflictError("This meet was cancelled.");
  if (meet.startsAt.getTime() > now.getTime()) throw new ConflictError("This meet hasn't started yet.");
  const settings = await loadSettings(tx);
  const [expected, existing] = await Promise.all([
    resolveExpectedAudience(tx, meet, settings.rollover),
    existingRecords(tx, meet.id),
  ]);
  const writes = [...expected]
    .filter((id) => !existing.has(id))
    .map((memberId) => ({ memberId, status: "absent" as const, durationMinutes: null, expected: true }));
  const { newlyAbsent } = await writeAttendance(tx, {
    meetId,
    actorId: viewer.memberId,
    source: "manual",
    importId: null,
    writes,
    existing,
  });
  await tx
    .update(meets)
    .set({ status: "completed", finalizedAt: meet.finalizedAt ?? now })
    .where(eq(meets.id, meetId));
  await nudgeAbsentees(
    tx,
    { meet, memberIds: newlyAbsent, actorId: viewer.memberId, now, windowDays: settings.excuseWindowDays },
    afterCommit,
  );
  const present = [...existing.values()].filter((r) => r.status === "present").length;
  return {
    meetId,
    present,
    absent: newlyAbsent.length + [...existing.values()].filter((r) => r.status === "absent").length,
  };
});

/* ---------- Excuses (§4) ---------- */

export const submitExcuse = action(
  submitExcuseSchema,
  async ({ recordId, reason, category }, { viewer, tx, now }) => {
    const [row] = await tx
      .select({ record: attendanceRecords, endsAt: meets.endsAt, meetId: meets.id })
      .from(attendanceRecords)
      .innerJoin(meets, eq(meets.id, attendanceRecords.meetId))
      .where(eq(attendanceRecords.id, recordId))
      .limit(1);
    if (!row || row.record.memberId !== viewer.memberId) throw new NotFoundError();
    const { excuseWindowDays } = await loadSettings(tx);
    if (!canSubmitExcuse(viewer, row.record, { endsAt: row.endsAt }, now, excuseWindowDays)) {
      if (row.record.status !== "absent")
        throw new ConflictError("You were marked present for this one, so there's nothing to explain.");
      if (row.record.excuseStatus === "accepted")
        throw new ConflictError("Your reason was already accepted.");
      const closed = new Date(row.endsAt.getTime() + excuseWindowDays * 86_400_000);
      throw new ForbiddenError(`The window for this one closed on ${formatDate(closed)}.`);
    }
    await tx
      .update(attendanceRecords)
      .set({
        excuseStatus: "pending",
        excuseReason: reason,
        excuseCategory: category,
        excuseSubmittedAt: now,
        excuseReviewedBy: null,
        excuseReviewedAt: null,
        excuseReviewNote: null,
      })
      .where(eq(attendanceRecords.id, recordId));
    // The audit keeps the flag change, not the reason text: that may be medical or personal (03 §5.3).
    await audit(tx, viewer.memberId, "attendance.excuse_submit", "attendance_record", recordId, {
      before: { excuseStatus: row.record.excuseStatus },
      after: { excuseStatus: "pending", category },
    });
    return { meetId: row.meetId };
  },
);

export const reviewExcuse = action(
  reviewExcuseSchema,
  async ({ recordId, decision, note }, { viewer, tx, now, afterCommit }) => {
    assertCan(viewer, "attendance.excuse_review", "Only attendance managers and council review reasons.");
    const [row] = await tx
      .select({ record: attendanceRecords, title: meets.title, meetId: meets.id })
      .from(attendanceRecords)
      .innerJoin(meets, eq(meets.id, attendanceRecords.meetId))
      .where(eq(attendanceRecords.id, recordId))
      .for("update")
      .limit(1);
    if (!row || !(await canViewMeetById(viewer, row.meetId, tx))) throw new NotFoundError();
    if (row.record.excuseStatus !== "pending") throw new ConflictError("Someone already reviewed this one.");
    if (row.record.memberId === viewer.memberId && !viewer.isTechAdmin)
      throw new ForbiddenError("Ask someone else to review your own reason.");
    await tx
      .update(attendanceRecords)
      .set({
        excuseStatus: decision,
        excuseReviewedBy: viewer.memberId,
        excuseReviewedAt: now,
        excuseReviewNote: note,
      })
      .where(eq(attendanceRecords.id, recordId));
    await audit(tx, viewer.memberId, "attendance.excuse_review", "attendance_record", recordId, {
      before: { excuseStatus: "pending" },
      after: { excuseStatus: decision },
    });
    await notify(
      tx,
      {
        recipients: [row.record.memberId],
        type: "attendance.excuse_decided",
        title:
          decision === "accepted"
            ? `Your reason for ${row.title} was accepted`
            : `Your reason for ${row.title} wasn't accepted`,
        body: note,
        link: `/meets/${row.meetId}`,
        actorId: viewer.memberId,
        entity: { type: "meet", id: row.meetId },
      },
      afterCommit,
    );
    return { recordId, decision };
  },
);

/* ---------- Past attendance migration (§6, tech admin) ---------- */

export const startMigrationImport = action(uploadSchema, async (input, { viewer, tx }) => {
  assertCan(viewer, "data.import", "Only the tech admin can import past attendance.");
  const settings = await loadSettings(tx);
  const text = input.file ? await fileText(input.file, "csv") : (input.text ?? "");
  const parsed = parseAttendanceCsv(text, {
    rollNoPattern: settings.rollNoPattern,
    meetTypes: settings.meetTypes.map((t) => t.key),
  });
  if (parsed.rows.length === 0)
    throw new ValidationError(
      "No usable rows found. Columns: meet title, date, type, email or roll no, status.",
    );
  const { roster } = await loadRoster(tx, new Set());
  const draft = buildMigrationDraft(parsed, roster);
  const [imp] = await tx
    .insert(attendanceImports)
    .values({
      meetId: null,
      source: "csv_migration",
      rawText: text,
      fileName: input.file?.name.slice(0, 200) ?? null,
      parsed: draft,
      createdBy: viewer.memberId,
    })
    .returning({ id: attendanceImports.id });
  return { importId: imp!.id };
});

/** Creates the historical meets (completed, custom audience = the people listed) and their records. */
export const commitMigrationImport = action(
  importIdSchema,
  async ({ importId }, { viewer, tx, now, afterCommit }) => {
    const imp = await lockImport(tx, viewer, importId);
    if (imp.source !== "csv_migration") throw new ValidationError("This isn't a past-attendance import.");
    const resolved = resolveMigrationDraft(imp.draft);
    if (resolved.summary.needYou > 0)
      throw new ValidationError(
        `${resolved.summary.needYou} ${resolved.summary.needYou === 1 ? "row still needs" : "rows still need"} you first.`,
      );
    const presentIds: string[] = [];
    let meetsCreated = 0;
    for (const g of resolved.groups) {
      if (!g.records.length) continue;
      // Historical meets: noon IST on the day, one hour long. Re-running the same file reuses them.
      const startsAt = new Date(`${g.date}T06:30:00Z`);
      const endsAt = new Date(startsAt.getTime() + 3_600_000);
      const [found] = await tx
        .select({ id: meets.id })
        .from(meets)
        .where(and(eq(meets.title, g.title), eq(meets.type, g.type), eq(meets.startsAt, startsAt)))
        .limit(1);
      let meetId = found?.id;
      if (!meetId) {
        const [created] = await tx
          .insert(meets)
          .values({
            title: g.title,
            type: g.type,
            mode: "offline",
            startsAt,
            endsAt,
            audience: { kind: "custom" },
            status: "completed",
            finalizedAt: now,
            createdBy: viewer.memberId,
          })
          .returning({ id: meets.id });
        meetId = created!.id;
        meetsCreated++;
      }
      await tx
        .insert(meetCustomAudience)
        .values(g.records.map((r) => ({ meetId: meetId!, memberId: r.memberId })))
        .onConflictDoNothing();
      const existing = await existingRecords(tx, meetId);
      const writes = g.records.map((r) => ({
        memberId: r.memberId,
        status: r.status,
        durationMinutes: null,
        expected: true,
      }));
      const { newlyPresent } = await writeAttendance(tx, {
        meetId,
        actorId: viewer.memberId,
        source: "migration",
        importId: imp.id,
        writes,
        existing,
      });
      presentIds.push(...newlyPresent);
    }
    await saveAliases(
      tx,
      viewer,
      imp.draft.rows.filter((r) => effectiveMember(r)),
    );
    await tx
      .update(attendanceImports)
      .set({ status: "committed", committedBy: viewer.memberId, committedAt: now })
      .where(eq(attendanceImports.id, imp.id));
    await audit(tx, viewer.memberId, "attendance.migration_import", "attendance_import", imp.id, {
      after: { meets: resolved.summary.meets, records: resolved.summary.records },
    });
    await awardAttendanceMilestones(tx, presentIds, afterCommit);
    return { meetsCreated, records: resolved.summary.records };
  },
);
