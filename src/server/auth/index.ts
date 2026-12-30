import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import { account, members, session, user, verification } from "@/server/db/schema";
import { appUrl, requireEnv } from "@/server/env";
import { decideSignIn, findAllowlistedMember, findMemberForUser, normaliseEmail } from "./allowlist";

/**
 * Better Auth (docs/04-auth-sso.md, D-036): Google is the only provider, users and sessions live in
 * our Postgres, and the allowlist is enforced in the user- and session-creation hooks, not in the UI.
 * Authorisation never reads Better Auth's own fields: tier and permissions come from `members`.
 */
function createAuth() {
  const baseURL = appUrl();
  return betterAuth({
    appName: "AIMS Workspace",
    baseURL,
    secret: requireEnv("BETTER_AUTH_SECRET"),
    trustedOrigins: [baseURL],
    database: drizzleAdapter(db, { provider: "pg", schema: { user, session, account, verification } }),
    emailAndPassword: { enabled: false },
    socialProviders: {
      google: {
        clientId: process.env.GOOGLE_CLIENT_ID ?? "",
        clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
        prompt: "select_account",
        // No `hd` restriction: personal Gmail is allowed [D-006].
      },
    },
    user: {
      additionalFields: {
        memberId: { type: "string", required: false, input: false },
      },
    },
    account: {
      // Each Google account is its own `user`; several can point at one member via member_emails.
      accountLinking: { enabled: false },
    },
    session: {
      // Long-lived for low friction on phones (docs/04 §4).
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
    },
    rateLimit: { enabled: true, window: 60, max: 30 },
    onAPIError: { errorURL: "/not-on-list" },
    databaseHooks: {
      user: {
        create: {
          before: async (newUser) => {
            const email = normaliseEmail(newUser.email);
            const gate = decideSignIn(newUser.emailVerified, await findAllowlistedMember(email));
            if (!gate.ok) throw new APIError("FORBIDDEN", { code: gate.code, message: gate.code });
            return { data: { ...newUser, email, memberId: gate.memberId } };
          },
        },
      },
      session: {
        create: {
          before: async (newSession) => {
            // Re-check on every sign-in: the member may have been deactivated since.
            const row = await findMemberForUser(newSession.userId);
            if (!row) throw new APIError("FORBIDDEN", { code: "not_on_list", message: "not_on_list" });
            if (row.status === "inactive")
              throw new APIError("FORBIDDEN", { code: "inactive", message: "inactive" });
            await db.update(members).set({ lastSeenAt: new Date() }).where(eq(members.id, row.memberId));
          },
        },
      },
    },
    plugins: [nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;
let instance: Auth | undefined;

/** Created on first use so builds and tests don't need auth secrets. */
export function getAuth(): Auth {
  instance ??= createAuth();
  return instance;
}
