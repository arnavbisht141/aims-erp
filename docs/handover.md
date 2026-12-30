# Yearly tech handover

Run this every year when the tech team changes (D-012, D-032, docs/04 §6). The same checklist is in the
app at **Admin → Handover**, where you can tick items and record the handover in the audit log.

## Before the handover meeting
1. **Every third-party account is owned by the society's Google account**, not a student's personal one:
   - Google Cloud project (holds the OAuth client)
   - Vercel team (hosting and cron)
   - Neon project (database)
   - Resend, plus the sending domain
   - GitHub organisation (the repo)
   - PostHog and Sentry, if they are switched on
2. The incoming tech admins have signed in to the app at least once.

## In the meeting
3. **App:** an outgoing tech admin opens Admin → Tech admins and grants the flag to each incoming admin.
   The app will not let you remove the last tech admin, so add the new admins first.
4. **Services:** add the incoming admins as members or owners of every service in step 1.
5. **Walk the repo together:** `README.md` → `CLAUDE.md` → `docs/README.md` → `docs/decisions.md`.
   Run `pnpm install && pnpm test` on the new admin's laptop to prove the setup works.

## After the meeting
6. **Remove outgoing admins** from every service, and remove their tech-admin flag in the app.
   They keep their honorable or alumni access.
7. **Rotate secrets** in Vercel (Production and Preview), then redeploy:
   - `BETTER_AUTH_SECRET`: rotating it signs everyone out, which is expected at handover
   - the Neon database password (update `DATABASE_URL` and `DATABASE_URL_DIRECT`)
   - `RESEND_API_KEY`, `CRON_SECRET`, `VOTER_HASH_SECRET`, `GOOGLE_CLIENT_SECRET`
8. **Record it:** Admin → Handover → "Record handover". This writes an audit entry with who handed over to whom.

## Every August (academic-year rollover)
Tiers move up on 1 August (IST) on their own. Nothing to deploy. Check that:
- new 1st years are on the allowlist (Admin → Members → Import CSV);
- specific-role grants that expired on 31 July are re-granted where needed (Admin → Roles);
- last year's 4th years show as alumni (the daily job flips them after rollover).

## If you're locked out
If no tech admin can sign in, someone with Vercel and Neon access runs the bootstrap script against production:

```
DATABASE_URL_DIRECT=<production direct URL> pnpm admin:bootstrap <email> "<Full Name>" <gradYear>
```

It allowlists the email, sets the tech-admin flag and writes an audit entry. Never put admin emails in code.
