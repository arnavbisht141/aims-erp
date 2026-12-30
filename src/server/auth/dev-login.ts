import "server-only";
import { makeSignature } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import { user } from "@/server/db/schema";
import { isDevLoginEnabled } from "@/server/env";
import { findAllowlistedMember, normaliseEmail } from "./allowlist";
import { getAuth } from "./index";

export type DevLoginResult =
  | { ok: true; cookie: { name: string; value: string; maxAge: number } }
  | { ok: false; status: 404 | 400 | 403 };

/**
 * Dev persona login (docs/04 §8). Only for local work and Playwright, since Google can't be automated:
 * - returns 404 unless NODE_ENV !== "production" AND ENABLE_DEV_LOGIN === "true";
 * - only accepts fictional seed members (@example.com);
 * - creates a real session through Better Auth's internal adapter, so the same hooks run.
 */
export async function devLogin(rawEmail: string): Promise<DevLoginResult> {
  if (!isDevLoginEnabled()) return { ok: false, status: 404 };
  const email = normaliseEmail(rawEmail);
  if (!email.endsWith("@example.com")) return { ok: false, status: 400 };
  const member = await findAllowlistedMember(email);
  if (!member || member.status === "inactive") return { ok: false, status: 403 };

  const ctx = await getAuth().$context;
  const [existing] = await db.select({ id: user.id }).from(user).where(eq(user.email, email)).limit(1);
  const userId =
    existing?.id ??
    (
      await ctx.internalAdapter.createUser(
        { email, name: member.name, emailVerified: true },
        { method: "admin" },
      )
    ).id;

  const session = await ctx.internalAdapter.createSession(userId);
  const value = `${session.token}.${await makeSignature(session.token, ctx.secret)}`;
  return {
    ok: true,
    cookie: { name: ctx.authCookies.sessionToken.name, value, maxAge: 60 * 60 * 24 * 30 },
  };
}
