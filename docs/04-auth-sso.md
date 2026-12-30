# 04. Authentication, SSO and Onboarding

**Decisions:** Google sign-in with **any** Google email (personal Gmail or `@dtu.ac.in`), allowed **only if the email is on the society allowlist**. No passwords [D-006]. The library is **Better Auth** with its Google provider, storing users and sessions in our own Postgres [D-036, which updates D-031 from Auth.js: Auth.js is now maintained by the Better Auth team, who recommend Better Auth for new projects].

> **[Verify]** every Better Auth API name below against the installed version's docs (`better-auth.com/docs`). The design holds even if names differ.

---

## 1. What went wrong last time (don't repeat)
- A shared password (`aims2026`) signed you in as *any* account; passwords were stored in plaintext.
- "Continue with Google" checked nothing, and an unknown email **defaulted to the admin account**.
- "Quick demo login" and "list all accounts" were public server actions, so anyone could call them in production.
- The middleware only checked that a cookie *existed*, not that it was valid.

## 2. Identity model
```
Better Auth  user  ──(memberId)──▶  members  ◀── member_emails (allowlist: 1..n emails per member)
     │                                  │
  sessions, accounts               tier derived from gradYear, isTechAdmin, status
```
- **`members`** is the society roster and the source of truth for who belongs. Rows are created by the tech admin (single add or CSV import [D-033]), **never** by sign-in.
- **`member_emails`** holds every email allowed to sign in as that member (e.g. personal Gmail **and** DTU email). Emails are stored lowercased and trimmed, and are unique across the table.
- **Better Auth `user`** is a login identity. Add a custom field `memberId` (FK). Several users may point to the same member, which lets someone use either of their Google accounts.
- Authorisation never reads Better Auth's own role fields. Tier and permissions come from `members` (see [03-rbac.md](03-rbac.md)). Don't use the Better Auth admin plugin's `role` as a source of truth.

## 3. Sign-in flow [Proposed]
```
/sign-in  →  "Continue with Google"  →  Google consent  →  Better Auth callback
   │
   ├─ user creation hook (first time this Google account is seen):
   │     look up member_emails by verified email
   │       ├─ not found               → reject → /not-on-list?email=…
   │       ├─ member.status=inactive  → reject → /not-on-list?reason=inactive
   │       └─ found & active/alumni   → create user with memberId
   │
   ├─ session creation hook (every sign-in):
   │     re-check member still active → otherwise reject
   │
   └─ success → if profile incomplete → /welcome (onboarding) else → redirect target or /
```
- Require Google's `email_verified = true`.
- Do **not** restrict by Google Workspace domain (`hd`), since personal Gmail is allowed [D-006].
- **Not-on-list page:** friendly and fun, not an error dump. Show the email they used, offer "Try a different Google account", and offer **"Request access"** [Proposed]. That creates an `access_requests` row (name, email, grad year, message) for the tech admin to approve with one tap. Approving creates the member and allowlists the email.
- Alumni (status `alumni`) can sign in; tier `honorable`.

## 4. Sessions
- Database sessions (Better Auth default) in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie.
- Long-lived for low friction: 30-day expiry, refreshed on use (e.g. `updateAge` 1 day) [Proposed]. Students should almost never have to sign in again on their phone.
- Sign out deletes the session. **Deactivating a member deletes all their sessions** (invariant §7.6 in 03).
- `getViewer()` (see 03 §8) resolves session → user → member → tier + permissions once per request using React `cache()`.
- Proxy/middleware: if there's no session cookie on a protected path, redirect to `/sign-in?next=…`. This is an optimisation only; real checks happen in the data access layer.

## 5. Onboarding (first sign-in) [Proposed; supports adoption D-003]
A playful, fast, 3-step flow on `/welcome`, designed for phones and finished in under 2 minutes:
1. **Hey 👋 Is this you?** Name and photo, prefilled from Google and editable. Optional pronouns.
2. **What are you into?** Pick skills and interests from chips (with search and add-your-own), plus an "Open to collaborate" toggle (feeds the collab board).
3. **Where can people find you?** GitHub, LinkedIn, LeetCode, Codeforces, Kaggle, portfolio (all optional), and phone/WhatsApp with an explicit **"show to members"** toggle (default off) [D-030].

Finish with a celebration moment and a "First steps" checklist on Home (join a project, save an opportunity, check upcoming meets). Roll number and grad year come from the roster import. Members can't edit their grad year; roll number is editable only if empty [Proposed].

## 6. Tech admin bootstrap and handover [D-012, D-032]
- **Bootstrap:** a CLI script `pnpm admin:bootstrap <email> <name> <gradYear>` upserts the member, allowlists the email and sets `isTechAdmin = true`, with an audit entry. Run it once against production after the first deploy. Never put admin emails in code.
- **Granting/transferring:** only tech admins can set the flag (`techadmin.manage`). The last tech admin can't remove themself.
- **Yearly handover checklist** (put it in the new repo's `docs/handover.md` and the admin console):
  1. All third-party accounts must be owned by a **society-owned Google account**, not a student's personal account: the Google Cloud project (OAuth client), Vercel team, Neon project, Resend (+ domain), GitHub org, PostHog, Sentry.
  2. Add the incoming tech admins in the app, and as members or owners of each service.
  3. Remove outgoing admins from services. Remove their app flag (they keep honorable/alumni access).
  4. Rotate secrets (`BETTER_AUTH_SECRET`, DB password, API keys). Rotating the auth secret signs everyone out, which is acceptable at handover.
  5. Walk through `docs/` together; record the handover in the audit log.

## 7. Google Cloud setup notes [Verify all]
- OAuth consent screen: **External**. Scopes: `openid`, `email`, `profile` only. These basic scopes normally don't require Google verification.
- **Publish the app ("In production").** In "Testing" status only listed test users (capped, ~100) can sign in, and refresh tokens expire after about 7 days. With ~200 members this would silently break.
- Authorised redirect URIs: production domain and local dev. **Vercel preview URLs are dynamic.** Either use a fixed staging domain, or Better Auth's OAuth proxy plugin for previews [Verify].
- Set app name, logo and support email (society account) so the consent screen looks legitimate.

## 8. Local development and testing
- Real Google sign-in works locally with a `localhost` redirect URI.
- **Dev persona login** (for local work and Playwright, since Google can't be automated):
  - Lives in a route like `/api/dev/sign-in-as`. It only works when `NODE_ENV !== "production"` **and** `ENABLE_DEV_LOGIN === "true"`. Otherwise it returns 404.
  - Only accepts members from the fictional seed (`@example.com`).
  - Creates a real session through Better Auth's server API, so it goes through the same hooks.
  - **A test asserts it returns 404 under production config.** CI fails otherwise.
- Seed data: fictional people with `@example.com` emails, covering every tier plus specific-role holders (see `reference/prototype-nextjs/data-seed.ts` for the old cast).

## 9. Security checklist
- [ ] No passwords anywhere; Google is the only provider in production.
- [ ] The allowlist is enforced in the **user creation and session creation** hooks, not just in the UI.
- [ ] Inactive members can't sign in; deactivation kills sessions.
- [ ] `trustedOrigins` / allowed callback URLs are set to known domains only.
- [ ] Rate limiting on auth endpoints is enabled (Better Auth has one built in [Verify]).
- [ ] Server Actions rely on Next.js's built-in origin check; no mutations through GET.
- [ ] Secrets are never `NEXT_PUBLIC_*`, and `.env*` is gitignored except `.env.example`.
- [ ] Errors shown to users are friendly and generic; details go to logs/Sentry only.
- [ ] Dev login is impossible in production (tested).
- [ ] Audit log entries for: tech-admin changes, tier overrides, role grants, member activation and deactivation, access-request decisions.
