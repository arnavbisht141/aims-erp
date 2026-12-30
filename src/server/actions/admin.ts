"use server";
import { and, asc, count, eq, inArray, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import {
  addMemberSchema,
  awardBadgeSchema,
  decideAccessRequestSchema,
  grantRoleSchema,
  handoverItemSchema,
  importMembersSchema,
  memberEmailSchema,
  memberStatusSchema,
  recordHandoverSchema,
  revokeRoleSchema,
  roleDefinitionSchema,
  techAdminSchema,
  tierOverrideSchema,
  updateMemberSchema,
} from "@/features/admin/schemas";
import {
  CHANGE_LABELS,
  parseMemberCsv,
  type ImportChange,
  type ImportPreview,
  type ImportPreviewRow,
  type MemberCsvRow,
  type ParsedMemberCsv,
} from "@/features/admin/member-csv";
import { formatDate, istMidnight } from "@/lib/dates";
import { cleanList, firstName, slugify } from "@/lib/format";
import { EDITABLE_SETTING_KEYS, HANDOVER_ITEMS, settingsSchema, type Settings } from "@/lib/settings";
import { TIER_LABELS } from "@/lib/tiers";
import { assertCan, canDefineRole, canGrantRole } from "@/server/authz/access";
import { academicYearEnd, isGraduated, nextRolloverDate, type Rollover } from "@/server/authz/tier";
import { loadSettings } from "@/server/data/settings";
import type { Tx } from "@/server/db";
import {
  accessRequests,
  badges,
  memberEmails,
  memberImports,
  memberRoles,
  members,
  roleDefinitions,
  session,
  settings,
  user,
} from "@/server/db/schema";
import { renderNotificationEmail } from "@/server/emails/templates";
import { appUrl } from "@/server/env";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  isUniqueViolation,
} from "@/server/errors";
import { audit } from "@/server/services/audit";
import { awardBadge } from "@/server/services/badges";
import { sendEmail } from "@/server/services/email";
import { notify } from "@/server/services/notify";
import { action } from "./_action";

/**
 * Admin console mutations (docs/modules/11). Every one: Zod parse → session viewer → permission →
 * transaction → audit entry for anything sensitive (docs/03 §7.5). The escalation invariants of
 * docs/03 §7 are enforced here, not in the UI, and tested in tests/integration/roles.test.ts.
 */

/* ---------------- helpers (not exported: a "use server" file may only export actions) ---------------- */

const DAY = 86_400_000;

/** "2027-07-31" → the instant that day ends in IST (so "until 31 July" includes 31 July). */
function endOfIstDay(value: string): Date {
  const [y, m, d] = value.split("-").map(Number) as [number, number, number];
  return new Date(istMidnight(y, m, d).getTime() + DAY);
}

function statusFor(gradYear: number, now: Date, rollover: Rollover): "active" | "alumni" {
  return isGraduated(gradYear, now, rollover) ? "alumni" : "active";
}

/** Emails are unique across the allowlist; say whose it is so the admin can sort it out. */
async function assertEmailsFree(tx: Tx, emails: string[], exceptMemberId?: string) {
  if (emails.length === 0) return;
  const taken = await tx
    .select({ email: memberEmails.email, memberId: members.id, name: members.name })
    .from(memberEmails)
    .innerJoin(members, eq(members.id, memberEmails.memberId))
    .where(inArray(memberEmails.email, emails));
  const clash = taken.find((t) => t.memberId !== exceptMemberId);
  if (clash) throw new ConflictError(`${clash.email} is already on the list for ${clash.name}.`);
}

/** Adding someone by hand or by import also settles any pending request from that email. */
async function settlePendingRequests(tx: Tx, emails: string[], viewerId: string, now: Date) {
  if (emails.length === 0) return;
  await tx
    .update(accessRequests)
    .set({ status: "approved", decidedBy: viewerId, decidedAt: now })
    .where(and(eq(accessRequests.status, "pending"), inArray(accessRequests.email, emails)));
}

/** Lock the active tech admins so two people can't remove "the other last one" at the same time. */
async function lockActiveTechAdmins(tx: Tx) {
  return tx
    .select({ id: members.id })
    .from(members)
    .where(and(eq(members.isTechAdmin, true), ne(members.status, "inactive")))
    .for("update");
}

async function upsertSetting(tx: Tx, key: keyof Settings, value: unknown, viewerId: string, now: Date) {
  await tx
    .insert(settings)
    .values({ key, value, updatedBy: viewerId })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedBy: viewerId, updatedAt: now } });
}

function rollNoConflict(err: unknown): never {
  if (isUniqueViolation(err, "members_roll_no_unique"))
    throw new ConflictError("That roll number belongs to someone else.");
  throw err;
}

/* ---------------- Members and allowlist ---------------- */

export const addMember = action(addMemberSchema, async (input, { viewer, tx, now }) => {
  assertCan(viewer, "members.manage");
  const emails = [input.email, ...input.altEmails.filter((e) => e !== input.email)];
  await assertEmailsFree(tx, emails);
  const { rollover } = await loadSettings(tx);
  const [m] = await tx
    .insert(members)
    .values({
      name: input.name,
      gradYear: input.gradYear,
      rollNo: input.rollNo,
      phone: input.phone,
      title: input.title,
      status: statusFor(input.gradYear, now, rollover),
    })
    .returning({ id: members.id })
    .catch(rollNoConflict);
  const id = m!.id;
  await tx
    .insert(memberEmails)
    .values(emails.map((email, i) => ({ memberId: id, email, isPrimary: i === 0 })));
  await settlePendingRequests(tx, emails, viewer.memberId, now);
  await audit(tx, viewer.memberId, "member.create", "member", id, {
    after: { name: input.name, emails, gradYear: input.gradYear, rollNo: input.rollNo, title: input.title },
  });
  return { id };
});

export const updateMember = action(updateMemberSchema, async (input, { viewer, tx, now }) => {
  assertCan(viewer, "members.manage");
  const [cur] = await tx.select().from(members).where(eq(members.id, input.memberId)).limit(1).for("update");
  if (!cur) throw new NotFoundError();
  const { rollover } = await loadSettings(tx);
  const status: "active" | "alumni" | "inactive" =
    cur.status === "inactive" ? "inactive" : statusFor(input.gradYear, now, rollover);
  const next = {
    name: input.name,
    gradYear: input.gradYear,
    rollNo: input.rollNo,
    phone: input.phone,
    title: input.title,
    status,
  };
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const k of Object.keys(next) as (keyof typeof next)[]) {
    if (cur[k] !== next[k]) {
      before[k] = cur[k];
      after[k] = next[k];
    }
  }
  if (Object.keys(after).length === 0) return { memberId: cur.id, changed: 0 };
  await tx
    .update(members)
    .set({ ...next, ...(next.phone ? {} : { phoneVisible: false }) })
    .where(eq(members.id, cur.id))
    .catch(rollNoConflict);
  await audit(tx, viewer.memberId, "member.update", "member", cur.id, { before, after });
  return { memberId: cur.id, changed: Object.keys(after).length };
});

export const addMemberEmail = action(memberEmailSchema, async ({ memberId, email }, { viewer, tx, now }) => {
  assertCan(viewer, "members.manage");
  const [m] = await tx.select({ id: members.id }).from(members).where(eq(members.id, memberId)).limit(1);
  if (!m) throw new NotFoundError();
  await assertEmailsFree(tx, [email]);
  const [existing] = await tx
    .select({ n: count() })
    .from(memberEmails)
    .where(eq(memberEmails.memberId, memberId));
  await tx.insert(memberEmails).values({ memberId, email, isPrimary: (existing?.n ?? 0) === 0 });
  await settlePendingRequests(tx, [email], viewer.memberId, now);
  await audit(tx, viewer.memberId, "member.email_add", "member", memberId, { after: { email } });
  return { email };
});

/**
 * Removing an email takes it off the allowlist *and* deletes the Better Auth login for it, so a
 * session on that Google account ends now rather than at its 30-day expiry (docs/04 §4).
 */
export const removeMemberEmail = action(memberEmailSchema, async ({ memberId, email }, { viewer, tx }) => {
  assertCan(viewer, "members.manage");
  const rows = await tx
    .select()
    .from(memberEmails)
    .where(eq(memberEmails.memberId, memberId))
    .orderBy(asc(memberEmails.createdAt))
    .for("update");
  const target = rows.find((r) => r.email === email);
  if (!target) throw new NotFoundError("That email isn't on their list.");
  if (rows.length === 1)
    throw new ConflictError("A member needs at least one email. Deactivate them instead.");
  await tx.delete(memberEmails).where(eq(memberEmails.id, target.id));
  if (target.isPrimary) {
    const next = rows.find((r) => r.id !== target.id)!;
    await tx.update(memberEmails).set({ isPrimary: true }).where(eq(memberEmails.id, next.id));
  }
  const logins = await tx.delete(user).where(eq(user.email, email)).returning({ id: user.id });
  await audit(tx, viewer.memberId, "member.email_remove", "member", memberId, {
    before: { email },
    after: { loginsRemoved: logins.length },
  });
  return { email, loginsRemoved: logins.length };
});

export const makePrimaryEmail = action(memberEmailSchema, async ({ memberId, email }, { viewer, tx }) => {
  assertCan(viewer, "members.manage");
  const rows = await tx.select().from(memberEmails).where(eq(memberEmails.memberId, memberId)).for("update");
  const target = rows.find((r) => r.email === email);
  if (!target) throw new NotFoundError("That email isn't on their list.");
  if (target.isPrimary) return { email };
  const before = rows.find((r) => r.isPrimary)?.email ?? null;
  await tx.update(memberEmails).set({ isPrimary: false }).where(eq(memberEmails.memberId, memberId));
  await tx.update(memberEmails).set({ isPrimary: true }).where(eq(memberEmails.id, target.id));
  await audit(tx, viewer.memberId, "member.email_primary", "member", memberId, {
    before: { primary: before },
    after: { primary: email },
  });
  return { email };
});

/**
 * Deactivate / reactivate (docs/03 §7.6): deactivation deletes every session of every login linked to
 * the member in the same transaction, so they are signed out everywhere within one request.
 */
export const setMemberStatus = action(
  memberStatusSchema,
  async ({ memberId, status }, { viewer, tx, now }) => {
    assertCan(viewer, "members.manage");
    const admins = await lockActiveTechAdmins(tx);
    const [m] = await tx.select().from(members).where(eq(members.id, memberId)).limit(1).for("update");
    if (!m) throw new NotFoundError();

    if (status === "inactive") {
      if (m.status === "inactive") return { status: m.status, sessionsEnded: 0 };
      if (m.id === viewer.memberId)
        throw new ForbiddenError("You can't deactivate yourself. Ask another tech admin.");
      if (m.isTechAdmin) {
        if (!viewer.isTechAdmin)
          throw new ForbiddenError("Only a tech admin can deactivate another tech admin.");
        if (admins.filter((a) => a.id !== m.id).length === 0)
          throw new ConflictError("At least one tech admin must stay active.");
      }
      await tx.update(members).set({ status: "inactive" }).where(eq(members.id, m.id));
      const ended = await tx
        .delete(session)
        .where(inArray(session.userId, tx.select({ id: user.id }).from(user).where(eq(user.memberId, m.id))))
        .returning({ id: session.id });
      await audit(tx, viewer.memberId, "member.deactivate", "member", m.id, {
        before: { status: m.status },
        after: { status: "inactive", sessionsEnded: ended.length },
      });
      return { status: "inactive" as const, sessionsEnded: ended.length };
    }

    if (m.status !== "inactive") return { status: m.status, sessionsEnded: 0 };
    const { rollover } = await loadSettings(tx);
    const next = statusFor(m.gradYear, now, rollover);
    await tx.update(members).set({ status: next }).where(eq(members.id, m.id));
    await audit(tx, viewer.memberId, "member.reactivate", "member", m.id, {
      before: { status: "inactive" },
      after: { status: next },
    });
    return { status: next, sessionsEnded: 0 };
  },
);

/* ---------------- CSV import (docs/modules/11, D-033) ---------------- */

type PlanItem = { row: ImportPreviewRow; data: MemberCsvRow | null };

async function planImport(tx: Tx, parsed: ParsedMemberCsv): Promise<PlanItem[]> {
  const valid = parsed.rows.flatMap((r) => (r.data ? [r.data] : []));
  const allEmails = valid.flatMap((d) => [d.email, ...d.altEmails]);
  const owners = allEmails.length
    ? await tx
        .select({ email: memberEmails.email, memberId: members.id, name: members.name })
        .from(memberEmails)
        .innerJoin(members, eq(members.id, memberEmails.memberId))
        .where(inArray(memberEmails.email, allEmails))
    : [];
  const ownerByEmail = new Map(owners.map((o) => [o.email, o]));
  const matchedIds = [...new Set(owners.map((o) => o.memberId))];
  const existing = matchedIds.length
    ? await tx.select().from(members).where(inArray(members.id, matchedIds))
    : [];
  const existingById = new Map(existing.map((m) => [m.id, m]));
  const rolls = valid.flatMap((d) => (d.rollNo ? [d.rollNo] : []));
  const rollOwners = rolls.length
    ? await tx
        .select({ id: members.id, name: members.name, rollNo: members.rollNo })
        .from(members)
        .where(inArray(members.rollNo, rolls))
    : [];
  const rollOwnerBy = new Map(rollOwners.map((r) => [r.rollNo, r]));

  return parsed.rows.map((r): PlanItem => {
    const base = {
      line: r.line,
      name: r.data?.name ?? r.raw.name ?? "",
      email: r.data?.email ?? r.raw.email ?? "",
      memberId: null,
      changes: [],
      addEmails: [],
    };
    if (!r.data) return { row: { ...base, action: "error", errors: r.errors }, data: null };
    const d = r.data;
    const emails = [d.email, ...d.altEmails];
    const ownerIds = [
      ...new Set(emails.flatMap((e) => (ownerByEmail.get(e) ? [ownerByEmail.get(e)!.memberId] : []))),
    ];
    if (ownerIds.length > 1) {
      const names = ownerIds.map((id) => existingById.get(id)?.name ?? "someone").join(" and ");
      return {
        row: { ...base, action: "error", errors: [`These emails belong to different members: ${names}.`] },
        data: null,
      };
    }
    const matched = ownerIds[0] ? existingById.get(ownerIds[0]) : undefined;
    const rollOwner = d.rollNo ? rollOwnerBy.get(d.rollNo) : undefined;
    if (rollOwner && rollOwner.id !== matched?.id) {
      return {
        row: {
          ...base,
          action: "error",
          errors: [`Roll number ${d.rollNo} already belongs to ${rollOwner.name}.`],
        },
        data: null,
      };
    }
    const addEmails = emails.filter((e) => !ownerByEmail.has(e));
    if (!matched) return { row: { ...base, action: "create", addEmails, errors: [] }, data: d };

    // Upsert by email: compare, never duplicate. Empty optional cells leave existing values alone.
    const changes: ImportChange[] = [];
    const consider = (
      field: ImportChange["field"],
      from: string | number | null,
      to: string | number | null,
    ) => {
      if (to === null || to === "" || String(from ?? "") === String(to)) return;
      changes.push({
        field,
        label: CHANGE_LABELS[field],
        from: from === null ? null : String(from),
        to: String(to),
      });
    };
    consider("name", matched.name, d.name);
    consider("gradYear", matched.gradYear, d.gradYear);
    consider("rollNo", matched.rollNo, d.rollNo);
    consider("phone", matched.phone, d.phone);
    consider("title", matched.title, d.title);
    const kind = changes.length || addEmails.length ? "update" : "unchanged";
    return { row: { ...base, memberId: matched.id, action: kind, changes, addEmails, errors: [] }, data: d };
  });
}

function summarise(parsed: ParsedMemberCsv, plan: PlanItem[], committed: boolean): ImportPreview {
  const counts = { create: 0, update: 0, unchanged: 0, error: 0 };
  for (const p of plan) counts[p.row.action]++;
  return {
    rows: plan.map((p) => p.row),
    counts,
    fileErrors: parsed.fileErrors,
    ignoredColumns: parsed.ignoredColumns,
    committed,
  };
}

/**
 * One action for both steps: `commit: false` is the dry run (nothing written), `commit: true`
 * re-plans against the current roster and writes. Nothing is written while any row is invalid,
 * unless the admin chose "import valid rows only". Each committed import is audited with counts.
 */
export const importMembers = action(
  importMembersSchema,
  async ({ csv, fileName, commit, validOnly }, { viewer, tx, now }) => {
    assertCan(viewer, "members.manage");
    const parsed = parseMemberCsv(csv);
    const plan = await planImport(tx, parsed);
    const preview = summarise(parsed, plan, false);
    if (!commit) return preview;
    if (parsed.fileErrors.length) throw new ValidationError(parsed.fileErrors[0]!);
    if (preview.counts.error > 0 && !validOnly) {
      throw new ValidationError(
        "Some rows have problems. Fix them, or choose to import only the valid rows.",
      );
    }
    const { rollover } = await loadSettings(tx);
    const imported: string[] = [];
    for (const { row, data } of plan) {
      if (!data || (row.action !== "create" && row.action !== "update")) continue;
      if (row.action === "create") {
        const [m] = await tx
          .insert(members)
          .values({
            name: data.name,
            gradYear: data.gradYear,
            rollNo: data.rollNo,
            phone: data.phone,
            title: data.title,
            status: statusFor(data.gradYear, now, rollover),
          })
          .returning({ id: members.id })
          .catch(rollNoConflict);
        await tx
          .insert(memberEmails)
          .values(row.addEmails.map((email, i) => ({ memberId: m!.id, email, isPrimary: i === 0 })));
      } else if (row.memberId) {
        const set: Partial<typeof members.$inferInsert> = {};
        for (const c of row.changes) {
          if (c.field === "name") set.name = data.name;
          else if (c.field === "gradYear") set.gradYear = data.gradYear;
          else if (c.field === "rollNo") set.rollNo = data.rollNo;
          else if (c.field === "phone") set.phone = data.phone;
          else set.title = data.title;
        }
        if (set.gradYear !== undefined) {
          const [cur] = await tx
            .select({ status: members.status })
            .from(members)
            .where(eq(members.id, row.memberId));
          if (cur && cur.status !== "inactive") set.status = statusFor(set.gradYear, now, rollover);
        }
        if (Object.keys(set).length)
          await tx.update(members).set(set).where(eq(members.id, row.memberId)).catch(rollNoConflict);
        if (row.addEmails.length)
          await tx
            .insert(memberEmails)
            .values(row.addEmails.map((email) => ({ memberId: row.memberId!, email })));
      }
      imported.push(data.email, ...data.altEmails);
    }
    await settlePendingRequests(tx, imported, viewer.memberId, now);
    const result = summarise(parsed, plan, true);
    const summary = { ...result.counts, rows: result.rows.length };
    const [run] = await tx
      .insert(memberImports)
      .values({
        rawText: csv,
        fileName: fileName || null,
        summary,
        validOnly,
        createdBy: viewer.memberId,
        createdAt: now,
      })
      .returning({ id: memberImports.id });
    await audit(tx, viewer.memberId, "members.import", "member_import", run!.id, {
      after: { ...summary, validOnly, fileName: fileName || null },
    });
    return result;
  },
);

/* ---------------- Access requests ---------------- */

/** Approve = create the member and allowlist the email in one transaction (docs/04 §3). */
export const decideAccessRequest = action(
  decideAccessRequestSchema,
  async (input, { viewer, tx, now, afterCommit }) => {
    assertCan(viewer, "members.manage");
    const [req] = await tx
      .select()
      .from(accessRequests)
      .where(eq(accessRequests.id, input.id))
      .limit(1)
      .for("update");
    if (!req) throw new NotFoundError();
    if (req.status !== "pending") throw new ConflictError("Someone already decided this one.");

    if (input.decision === "decline") {
      await tx
        .update(accessRequests)
        .set({ status: "declined", decidedBy: viewer.memberId, decidedAt: now })
        .where(eq(accessRequests.id, req.id));
      await audit(tx, viewer.memberId, "access_request.decline", "access_request", req.id, {
        before: { status: "pending" },
        after: { status: "declined", email: req.email },
      });
      return { status: "declined" as const, memberId: null, emailed: false };
    }

    const gradYear = input.gradYear ?? req.gradYear;
    if (!gradYear)
      throw new ValidationError("Add their graduation year to approve.", {
        gradYear: ["Add their graduation year to approve."],
      });
    const name = input.name?.trim() || req.name;
    await assertEmailsFree(tx, [req.email]);
    const { rollover, emailEnabled } = await loadSettings(tx);
    const [m] = await tx
      .insert(members)
      .values({ name, gradYear, status: statusFor(gradYear, now, rollover) })
      .returning({ id: members.id });
    await tx.insert(memberEmails).values({ memberId: m!.id, email: req.email, isPrimary: true });
    await tx
      .update(accessRequests)
      .set({ status: "approved", decidedBy: viewer.memberId, decidedAt: now })
      .where(eq(accessRequests.id, req.id));
    await audit(tx, viewer.memberId, "access_request.approve", "access_request", req.id, {
      before: { status: "pending" },
      after: { status: "approved", email: req.email, memberId: m!.id },
    });
    await audit(tx, viewer.memberId, "member.create", "member", m!.id, {
      after: { name, emails: [req.email], gradYear, source: "access_request" },
    });
    if (emailEnabled) {
      afterCommit(async () => {
        const mail = await renderNotificationEmail(
          {
            title: "You're on the AIMS list",
            body: "Sign in with this Google account and you're in.",
            link: "/sign-in",
          },
          appUrl(),
        );
        await sendEmail({ to: req.email, subject: "You're on the AIMS list", ...mail });
      });
    }
    return { status: "approved" as const, memberId: m!.id, emailed: emailEnabled };
  },
);

/* ---------------- Tier overrides and tech admins (tech admin only, 03 §7.3) ---------------- */

export const setTierOverride = action(tierOverrideSchema, async (input, { viewer, tx, now, afterCommit }) => {
  assertCan(viewer, "tier.override", "Only tech admins can set tier overrides.");
  const [m] = await tx.select().from(members).where(eq(members.id, input.memberId)).limit(1).for("update");
  if (!m) throw new NotFoundError();
  // Clearing an override that isn't there changes nothing: no audit entry, no notification.
  if (!input.tier && !m.tierOverride) return { memberId: m.id };
  const until = input.tier && input.until ? endOfIstDay(input.until) : null;
  if (until && until <= now)
    throw new ValidationError("Pick a date in the future.", { until: ["Pick a date in the future."] });
  const before = { tier: m.tierOverride, reason: m.tierOverrideReason, until: m.tierOverrideUntil };
  const after = input.tier
    ? { tier: input.tier, reason: input.reason, until }
    : { tier: null, reason: null, until: null };
  await tx
    .update(members)
    .set({ tierOverride: after.tier, tierOverrideReason: after.reason, tierOverrideUntil: after.until })
    .where(eq(members.id, m.id));
  await audit(tx, viewer.memberId, input.tier ? "tier.override_set" : "tier.override_clear", "member", m.id, {
    before,
    after,
  });
  await notify(
    tx,
    {
      recipients: [m.id],
      type: "role.changed",
      actorId: viewer.memberId,
      title: input.tier
        ? `You're ${TIER_LABELS[input.tier]} in the app now`
        : "Your tier follows your year again",
      body: input.tier && until ? `Until ${formatDate(new Date(until.getTime() - 1))}.` : null,
      link: "/me",
    },
    afterCommit,
  );
  return { memberId: m.id };
});

export const setTechAdmin = action(
  techAdminSchema,
  async ({ memberId, value }, { viewer, tx, afterCommit }) => {
    assertCan(viewer, "techadmin.manage", "Only tech admins can change who's a tech admin.");
    const admins = await lockActiveTechAdmins(tx);
    const [m] = await tx
      .select({
        id: members.id,
        name: members.name,
        status: members.status,
        isTechAdmin: members.isTechAdmin,
      })
      .from(members)
      .where(eq(members.id, memberId))
      .limit(1)
      .for("update");
    if (!m) throw new NotFoundError();
    if (m.isTechAdmin === value) return { memberId, isTechAdmin: value };
    if (value && m.status === "inactive")
      throw new ConflictError("They're deactivated. Reactivate them first.");
    // 03 §7.4: at least one active tech admin must always exist.
    if (!value && admins.filter((a) => a.id !== m.id).length === 0) {
      throw new ConflictError(
        m.id === viewer.memberId
          ? "You're the last tech admin. Make someone else a tech admin before you step down."
          : "At least one tech admin must remain.",
      );
    }
    await tx.update(members).set({ isTechAdmin: value }).where(eq(members.id, m.id));
    await audit(tx, viewer.memberId, value ? "techadmin.grant" : "techadmin.revoke", "member", m.id, {
      before: { isTechAdmin: !value },
      after: { isTechAdmin: value },
    });
    await notify(
      tx,
      {
        recipients: [m.id],
        type: "role.changed",
        actorId: viewer.memberId,
        title: value ? "You're a tech admin now" : "You're no longer a tech admin",
        body: value
          ? "You can manage members, settings and imports. The handover checklist is in Admin."
          : null,
        link: value ? "/admin" : "/me",
      },
      afterCommit,
    );
    return { memberId, isTechAdmin: value };
  },
);

/* ---------------- Roles (03 §3, §7.1–7.2) ---------------- */

const ESCALATION =
  "You can only use permissions you hold yourself, and admin-only permissions need a tech admin.";

export const saveRoleDefinition = action(roleDefinitionSchema, async (input, { viewer, tx }) => {
  assertCan(viewer, "roles.define");
  const fields = { label: input.label, description: input.description, permissions: input.permissions };
  if (input.mode === "create") {
    if (!canDefineRole(viewer, input.permissions)) throw new ForbiddenError(ESCALATION);
    const [exists] = await tx
      .select({ key: roleDefinitions.key })
      .from(roleDefinitions)
      .where(eq(roleDefinitions.key, input.key))
      .limit(1);
    if (exists) throw new ValidationError("That key is taken.", { key: ["That key is taken. Try another."] });
    await tx.insert(roleDefinitions).values({ key: input.key, ...fields, isSystem: false });
    await audit(tx, viewer.memberId, "role.create", "role", input.key, { after: fields });
    return { key: input.key };
  }
  const [cur] = await tx
    .select()
    .from(roleDefinitions)
    .where(eq(roleDefinitions.key, input.key))
    .limit(1)
    .for("update");
  if (!cur) throw new NotFoundError("That role doesn't exist any more.");
  // Editing needs every permission the role has now *and* will have: no stripping or padding roles you couldn't build.
  if (!canDefineRole(viewer, [...cur.permissions, ...input.permissions]))
    throw new ForbiddenError(ESCALATION);
  await tx.update(roleDefinitions).set(fields).where(eq(roleDefinitions.key, cur.key));
  await audit(tx, viewer.memberId, "role.update", "role", cur.key, {
    before: { label: cur.label, description: cur.description, permissions: cur.permissions },
    after: fields,
  });
  return { key: cur.key };
});

/** Grants expire at the next rollover by default [Open B4]; the granter can pick "permanent" or a date. */
export const grantRole = action(grantRoleSchema, async (input, { viewer, tx, now, afterCommit }) => {
  assertCan(viewer, "roles.grant");
  const [role] = await tx
    .select()
    .from(roleDefinitions)
    .where(eq(roleDefinitions.key, input.roleKey))
    .limit(1);
  if (!role) throw new NotFoundError("That role doesn't exist any more.");
  if (!canGrantRole(viewer, role.permissions))
    throw new ForbiddenError("You can only grant roles whose permissions you hold yourself.");
  const [m] = await tx
    .select({ id: members.id, name: members.name, status: members.status })
    .from(members)
    .where(eq(members.id, input.memberId))
    .limit(1);
  if (!m) throw new NotFoundError();
  if (m.status === "inactive") throw new ConflictError("They're deactivated. Reactivate them first.");

  const { rollover } = await loadSettings(tx);
  const expiresAt =
    input.expiry === "permanent"
      ? null
      : input.expiry === "rollover"
        ? nextRolloverDate(now, rollover)
        : endOfIstDay(input.until!);
  if (expiresAt && expiresAt <= now)
    throw new ValidationError("Pick a date in the future.", { until: ["Pick a date in the future."] });

  const open = await tx
    .select()
    .from(memberRoles)
    .where(
      and(
        eq(memberRoles.memberId, m.id),
        eq(memberRoles.roleKey, role.key),
        isNull(memberRoles.scope),
        isNull(memberRoles.revokedAt),
      ),
    )
    .for("update");
  for (const g of open) {
    if (!g.expiresAt || g.expiresAt > now) {
      throw new ConflictError(
        `${firstName(m.name)} already holds ${role.label}. Revoke it first to change the end date.`,
      );
    }
    // An expired grant still occupies the one-active-grant index until it's closed. Closing it at its
    // own expiry keeps the history honest ("expired", not "revoked").
    await tx.update(memberRoles).set({ revokedAt: g.expiresAt }).where(eq(memberRoles.id, g.id));
  }
  const [g] = await tx
    .insert(memberRoles)
    .values({ memberId: m.id, roleKey: role.key, grantedBy: viewer.memberId, grantedAt: now, expiresAt })
    .returning({ id: memberRoles.id });
  await audit(tx, viewer.memberId, "role.grant", "member", m.id, {
    after: { roleKey: role.key, grantId: g!.id, expiresAt },
  });
  await notify(
    tx,
    {
      recipients: [m.id],
      type: "role.changed",
      actorId: viewer.memberId,
      title: `You're now ${role.label}`,
      body: expiresAt ? `Until ${formatDate(new Date(expiresAt.getTime() - 1))}.` : "No end date.",
      link: `/people/${m.id}`,
      entity: { type: "member_role", id: g!.id },
    },
    afterCommit,
  );
  return { grantId: g!.id, expiresAt };
});

export const revokeRole = action(revokeRoleSchema, async ({ grantId }, { viewer, tx, now, afterCommit }) => {
  assertCan(viewer, "roles.grant");
  const [g] = await tx
    .select({
      id: memberRoles.id,
      memberId: memberRoles.memberId,
      roleKey: memberRoles.roleKey,
      expiresAt: memberRoles.expiresAt,
      revokedAt: memberRoles.revokedAt,
      label: roleDefinitions.label,
      permissions: roleDefinitions.permissions,
    })
    .from(memberRoles)
    .innerJoin(roleDefinitions, eq(roleDefinitions.key, memberRoles.roleKey))
    .where(eq(memberRoles.id, grantId))
    .limit(1)
    .for("update");
  if (!g) throw new NotFoundError();
  if (g.revokedAt || (g.expiresAt && g.expiresAt <= now))
    throw new ConflictError("That role has already ended.");
  if (!canGrantRole(viewer, g.permissions))
    throw new ForbiddenError("You can only revoke roles whose permissions you hold yourself.");
  await tx
    .update(memberRoles)
    .set({ revokedAt: now, revokedBy: viewer.memberId })
    .where(eq(memberRoles.id, g.id));
  await audit(tx, viewer.memberId, "role.revoke", "member", g.memberId, {
    before: { roleKey: g.roleKey, grantId: g.id, expiresAt: g.expiresAt },
    after: { revokedAt: now },
  });
  await notify(
    tx,
    {
      recipients: [g.memberId],
      type: "role.changed",
      actorId: viewer.memberId,
      title: `Your ${g.label} role has ended`,
      link: "/me",
    },
    afterCommit,
  );
  return { grantId: g.id };
});

/* ---------------- Settings ---------------- */

const SETTING_ERRORS: Record<(typeof EDITABLE_SETTING_KEYS)[number], string> = {
  rollover: "Pick a real date, like 1 August.",
  excuseWindowDays: "Use a whole number of days between 0 and 60.",
  presentThreshold: "Use whole minutes and a share between 0% and 100%.",
  meetTypes: "Each meet type needs a name, and keep at least one.",
  resourceTopics: "Keep at least one topic.",
  rollNoPattern: "That isn't a valid pattern.",
  emailEnabled: "Pick on or off.",
};

export const updateSetting = action(
  z.object({ key: z.enum(EDITABLE_SETTING_KEYS), value: z.unknown() }),
  async ({ key, value }, { viewer, tx, now }) => {
    assertCan(viewer, "settings.manage");
    const parsed = settingsSchema.shape[key].safeParse(value);
    if (!parsed.success) throw new ValidationError(SETTING_ERRORS[key], { value: [SETTING_ERRORS[key]] });
    let next: unknown = parsed.data;
    if (key === "rollover") {
      const r = parsed.data as Settings["rollover"];
      // 2027 is not a leap year, so 29 Feb is rejected: a rollover must exist every year.
      if (new Date(Date.UTC(2027, r.month - 1, r.day)).getUTCMonth() !== r.month - 1) {
        throw new ValidationError(SETTING_ERRORS.rollover, { value: [SETTING_ERRORS.rollover] });
      }
    }
    if (key === "rollNoPattern") {
      try {
        new RegExp(parsed.data as string);
      } catch {
        throw new ValidationError(SETTING_ERRORS.rollNoPattern, { value: [SETTING_ERRORS.rollNoPattern] });
      }
    }
    if (key === "meetTypes") {
      const types = (parsed.data as Settings["meetTypes"]).map((t) => ({
        key: t.key.trim(),
        label: t.label.trim(),
      }));
      if (
        types.some((t) => !/^[a-z][a-z0-9_]{1,30}$/.test(t.key)) ||
        new Set(types.map((t) => t.key)).size !== types.length
      ) {
        throw new ValidationError("Meet type keys must be unique lowercase words.", {
          value: ["Meet type keys must be unique lowercase words."],
        });
      }
      next = types;
    }
    if (key === "resourceTopics") next = cleanList(parsed.data as string[], 50);
    const before = (await loadSettings(tx))[key];
    await upsertSetting(tx, key, next, viewer.memberId, now);
    await audit(tx, viewer.memberId, "settings.update", "setting", key, { before, after: next });
    return { key };
  },
);

/* ---------------- Handover (docs/04 §6) ---------------- */

export const saveHandoverItem = action(
  handoverItemSchema,
  async ({ itemId, done, note }, { viewer, tx, now }) => {
    assertCan(viewer, "techadmin.manage");
    const current = (await loadSettings(tx)).handover;
    await upsertSetting(
      tx,
      "handover",
      { items: { ...current.items, [itemId]: { done, note } } },
      viewer.memberId,
      now,
    );
    return { itemId, done };
  },
);

/** Snapshot the checklist into the audit log, then untick it for next year (notes carry over). */
export const recordHandover = action(recordHandoverSchema, async ({ note }, { viewer, tx, now }) => {
  assertCan(viewer, "techadmin.manage");
  const s = await loadSettings(tx);
  const admins = await tx
    .select({ name: members.name })
    .from(members)
    .where(and(eq(members.isTechAdmin, true), ne(members.status, "inactive")))
    .orderBy(asc(members.name));
  const E = academicYearEnd(now, s.rollover);
  const items = HANDOVER_ITEMS.map((i) => ({
    id: i.id,
    done: s.handover.items[i.id]?.done ?? false,
    note: s.handover.items[i.id]?.note ?? "",
  }));
  await audit(tx, viewer.memberId, "handover.record", "handover", `${E - 1}-${String(E).slice(2)}`, {
    after: { items, note, techAdmins: admins.map((a) => a.name) },
  });
  await upsertSetting(
    tx,
    "handover",
    { items: Object.fromEntries(items.map((i) => [i.id, { done: false, note: i.note }])) },
    viewer.memberId,
    now,
  );
  return { recorded: true };
});

/* ---------------- Badges (docs/modules/10 §2) ---------------- */

/**
 * A council shout-out (D-028): needs badge.award and a message, and is audited. Naming a new
 * shout-out creates a manual badge in the catalogue (badge.manage_catalog), so each one shows up on
 * profiles with its own name, e.g. "MVP of TechFest 2027".
 */
export const awardManualBadge = action(awardBadgeSchema, async (input, { viewer, tx, afterCommit }) => {
  assertCan(viewer, "badge.award");
  if (input.memberId === viewer.memberId)
    throw new ForbiddenError("You can't give yourself a badge. Ask another council member.");
  const [m] = await tx
    .select({ id: members.id, name: members.name, status: members.status })
    .from(members)
    .where(eq(members.id, input.memberId))
    .limit(1);
  if (!m) throw new NotFoundError();
  if (m.status === "inactive") throw new ConflictError("They're deactivated, so they can't receive badges.");

  let key: string;
  if (input.newBadgeName) {
    assertCan(viewer, "badge.manage_catalog", "Creating a new badge needs catalogue access.");
    const slug = slugify(input.newBadgeName).replace(/-/g, "_").slice(0, 40);
    if (!slug)
      throw new ValidationError("Give the badge a name with letters in it.", {
        newBadgeName: ["Give the badge a name with letters in it."],
      });
    key = `special_${slug}`;
    const [existing] = await tx.select({ key: badges.key }).from(badges).where(eq(badges.key, key)).limit(1);
    if (!existing) {
      await tx.insert(badges).values({
        key,
        name: input.newBadgeName,
        description: "A council shout-out.",
        category: "special",
        kind: "manual",
      });
      await audit(tx, viewer.memberId, "badge.create", "badge", key, { after: { name: input.newBadgeName } });
    }
  } else {
    const [b] = await tx.select().from(badges).where(eq(badges.key, input.badgeKey!)).limit(1);
    if (!b || b.kind !== "manual" || !b.isActive)
      throw new ValidationError("Pick a shout-out badge.", { badgeKey: ["Pick a shout-out badge."] });
    key = b.key;
  }
  const awarded = await awardBadge(
    tx,
    { memberId: m.id, badgeKey: key, awardedBy: viewer.memberId, message: input.message },
    afterCommit,
  );
  if (!awarded) throw new ConflictError(`${firstName(m.name)} already has that badge.`);
  await audit(tx, viewer.memberId, "badge.award", "member", m.id, {
    after: { badgeKey: key, message: input.message },
  });
  return { badgeKey: key };
});
