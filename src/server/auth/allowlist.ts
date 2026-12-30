import "server-only";
import { eq } from "drizzle-orm";
import { db, type Queryable } from "@/server/db";
import { memberEmails, members, user } from "@/server/db/schema";

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Look up the roster entry for a sign-in email. Members are created by admins, never by sign-in. */
export async function findAllowlistedMember(email: string, q: Queryable = db) {
  const [row] = await q
    .select({ memberId: members.id, status: members.status, name: members.name })
    .from(memberEmails)
    .innerJoin(members, eq(members.id, memberEmails.memberId))
    .where(eq(memberEmails.email, normaliseEmail(email)))
    .limit(1);
  return row ?? null;
}

export async function findMemberForUser(userId: string, q: Queryable = db) {
  const [row] = await q
    .select({ memberId: members.id, status: members.status })
    .from(user)
    .innerJoin(members, eq(members.id, user.memberId))
    .where(eq(user.id, userId))
    .limit(1);
  return row ?? null;
}

export type GateResult =
  { ok: true; memberId: string } | { ok: false; code: "not_on_list" | "inactive" | "email_unverified" };

/** The allowlist rule, as a pure decision over the lookup (docs/04 §3). */
export function decideSignIn(
  emailVerified: boolean,
  row: { memberId: string; status: "active" | "alumni" | "inactive" } | null,
): GateResult {
  if (!emailVerified) return { ok: false, code: "email_unverified" };
  if (!row) return { ok: false, code: "not_on_list" };
  if (row.status === "inactive") return { ok: false, code: "inactive" };
  return { ok: true, memberId: row.memberId };
}
