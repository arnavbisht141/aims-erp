# AIMS Workspace

The private web app for **AIMS (AI & ML Society, DTU)**. Meets and attendance, projects and teammates,
opportunities, resources and learning, tasks, polls, announcements, events and the content calendar, for
about 200 members who sign in with Google.

- **Product and rules:** [docs/README.md](docs/README.md) is the handoff pack. Decisions are in
  [docs/decisions.md](docs/decisions.md) (cite `D-0xx` IDs in PRs).
- **Rules for coding agents and humans:** [CLAUDE.md](CLAUDE.md).
- **Yearly handover:** [docs/handover.md](docs/handover.md).
- **What is built right now**, defaults in effect and known gaps: [docs/12-build-status.md](docs/12-build-status.md).

## Stack

Next.js 16 (App Router, Cache Components, Server Actions) · React 19 · TypeScript (strict) · Tailwind CSS v4 ·
Radix primitives + vaul + sonner · Motion · Drizzle ORM on Postgres (Neon in production) · Better Auth (Google
only) · Zod 4 · Resend · Vercel (hosting + cron) · Vitest + PGlite · Playwright.

## Local setup

You need Node 22+ and pnpm (`corepack enable`). For the database, the quickest start needs nothing else:
`pnpm db:local` runs a real Postgres server (PGlite, the same engine the tests use) on port 5433. A free Neon
dev branch or Postgres in Docker works too and behaves more like production.

```bash
pnpm install
pnpm db:local                       # terminal 1: leave it running (data persists in .pglite/dev)
cp .env.example .env.local          # then set:
                                    #   DATABASE_URL=postgres://postgres@127.0.0.1:5433/postgres
                                    #   BETTER_AUTH_SECRET=<openssl rand -base64 32>
                                    #   ENABLE_DEV_LOGIN=true
pnpm db:migrate                     # applies drizzle/*.sql
pnpm db:seed --reset                # fictional @example.com members and content (never production)
pnpm dev                            # http://localhost:3000 → pick a persona on the sign-in page
```

**If something fails locally:**
- **Demo login returns 500, or `db:migrate`/`db:seed` cannot connect:** the database isn't running. Start
  `pnpm db:local` and keep that terminal open while you work.
- **Stopping the database:** press Ctrl+C in its terminal so it can shut down cleanly. If it was killed some
  other way, the next start removes the stale lock file on its own. If PGlite still won't start, the script
  prints how to move `.pglite/dev` aside and re-seed (it only ever holds seed data).
- **Duplicate keys in `.env.local`:** if a key appears twice, the last line wins. Keep one line per key.

**End-to-end tests** run against `next dev` on port 3100 with the dev login, so they need the migrated, seeded
database above: `pnpm test:e2e`. For a visual review of every main screen at phone width, run
`SCREENSHOTS=1 pnpm test:e2e screens --project=mobile` and open `test-results/screens/mobile/`.

Google sign-in needs `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` (docs/04 §7). For local work the **dev persona
login** is enough: it needs `NODE_ENV !== "production"` **and** `ENABLE_DEV_LOGIN=true`, accepts only seeded
`@example.com` members, and returns 404 in production (tested).

| Persona | What they show |
|---|---|
| Arjun Nair | 1st year (least access) |
| Meher Gill | 1st year with the attendance-manager role |
| Dev Khanna | 2nd year, co-head |
| Ananya Iyer | 3rd year, council |
| Riya Malhotra | 4th year, honorable |
| Arnav Admin | tech admin |
| Nia Joiner | allowlisted but not onboarded yet |

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Dev server |
| `pnpm typecheck` | Generates route types (`next typegen`), then `tsc --noEmit` |
| `pnpm lint` / `pnpm format` | ESLint (zero warnings) / Prettier |
| `pnpm test` | Unit + integration tests (in-process PGlite, no database needed) |
| `pnpm test:e2e` | Playwright against `next dev` (needs a migrated, seeded database) |
| `pnpm db:generate` | Writes a new migration from schema changes. Review the SQL and commit it |
| `pnpm db:migrate` | Applies migrations (uses `DATABASE_URL_DIRECT`) |
| `pnpm db:seed [--reset] [--yes]` | Fictional data. Refuses production; non-local hosts need `--yes` |
| `pnpm db:local` | Local Postgres on 127.0.0.1:5433 with nothing to install (`--memory` for a throwaway one) |
| `pnpm admin:bootstrap <email> "<name>" <gradYear>` | Creates the first tech admin (run once after the first deploy) |

## How the code is organised

```
src/
  app/                 routes. (auth) = sign-in, onboarding; (app) = the signed-in shell; api/ = auth, cron, dev login
  components/ui        design-system primitives (Button, Sheet, Field, ...)
  components/shared    composites used across modules (PersonChip, DeadlineBadge, RichText, ...)
  components/shell     sidebar, bottom nav, top bar, route config
  features/<module>    module UI (client components and server pieces)
  server/
    authz/             permissions, tiers, can()/assertCan(), object policies (the ONLY place for authz)
    data/              the data access layer: every read, viewer-first, applies visibility and redaction
    actions/           server actions, all wrapped in action() (validate, authenticate, transaction, audit)
    services/          audit, notify, email, badges, attendance import, cron jobs, link preview
    db/                Drizzle client and schema (one file per domain)
  lib/                 shared pure code: dates (IST), tiers, validation schemas, settings defaults
drizzle/               committed SQL migrations
scripts/               seed, bootstrap-admin
tests/                 unit, integration (PGlite), e2e (Playwright)
```

Three rules hold everywhere (details in [CLAUDE.md](CLAUDE.md)):

1. **Reads** go through `src/server/data/*`, which takes the viewer and returns only what that viewer may see.
   Components can't import the database (ESLint enforces it).
2. **Writes** go through `action()`: Zod parse → viewer from session → permission check → transaction → audit →
   revalidate. A unit test fails if an exported server action isn't wrapped.
3. **Permissions** are constants in `src/server/authz/permissions.ts`. Tiers and specific roles map to them; features
   call `can(viewer, "…")`, never `tier === "council"`.

## Deploying (first time)

1. Create everything under the **society's** Google account (docs/handover.md): Neon project, Vercel project linked to
   the GitHub repo, Google OAuth client (redirect URI `https://<domain>/api/auth/callback/google`), Resend domain.
2. In Vercel → Settings → Environment Variables (Production), set every variable in `.env.example` except
   `ENABLE_DEV_LOGIN`. Use the Neon **pooled** URL for `DATABASE_URL` and the direct URL for `DATABASE_URL_DIRECT`.
   Generate secrets with `openssl rand -base64 32`.
3. Run migrations from your machine against production: `DATABASE_URL_DIRECT=<prod direct url> pnpm db:migrate`.
   Never seed production.
4. Deploy (push to `main` via a reviewed PR). `vercel.json` registers the daily cron (08:00 IST), which calls
   `/api/cron/daily` with `CRON_SECRET`.
5. Bootstrap the first tech admin: `DATABASE_URL_DIRECT=<prod direct url> pnpm admin:bootstrap <email> "<name>" <gradYear>`.
6. Sign in, then go to Admin → Members → Import CSV to allowlist everyone.

### Schema changes later

Edit `src/server/db/schema/*` → `pnpm db:generate` → read the generated SQL → commit it with the code →
after merge, run `pnpm db:migrate` against production. The app never migrates itself on boot. CI fails if the
schema and the committed migrations disagree.
