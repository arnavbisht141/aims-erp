# 07. Architecture and Stack

**Chosen for:** one developer who wants to learn the most relevant modern web stack, a free-tier budget, about 200 users, and yearly handover to new students [D-025, D-032, D-035, D-038].

## 1. Decision: one TypeScript Next.js app [D-035]
The old repo split into two directions: a Next.js monolith (Drizzle + Neon) and, on the `dev` branch, a Next.js frontend plus a **FastAPI** backend on Render. For a solo developer the monolith wins:
- **One language, one deploy, one repo.** Types flow from the DB schema to the UI.
- **Next.js + React Server Components + Server Actions + Postgres + TypeScript** is the most in-demand full-stack skill set in 2026, which serves the learning goal.
- Vercel and Neon free tiers cover this scale; Render's free tier sleeps (cold starts).
- The FastAPI branch's good ideas are **ported as rules**, not as code: hashed tokens, timing-safe auth, rate limiting, privacy snapshot tests, ballot pseudonymisation. See [09-lessons-learned.md](09-lessons-learned.md).

Rule from the old docs that still holds: **no microservices, no Redis, no queues** at this scale. One exception: a **daily Vercel Cron** job (digest, reminders, housekeeping).

## 2. Stack [Verify versions and APIs at project start]
| Layer | Choice | Why / what you'll learn |
|---|---|---|
| Framework | **Next.js** (latest stable, App Router) + **React 19** | Server Components for data fetching, Server Actions for mutations, streaming, route groups and layouts |
| Language | **TypeScript** `strict` | End-to-end types |
| Styling | **Tailwind CSS v4** (CSS-first `@theme` tokens) | Design tokens as CSS variables |
| Components | **shadcn/ui** (Radix-based, copied into the repo) | Accessible primitives you own and restyle. Includes Drawer (vaul) for mobile sheets and Sonner for toasts |
| Motion | **Motion** (`motion/react`) | Layout animations, gestures, spring physics, with restraint (see 08) |
| Icons | **Lucide** or **Phosphor** (pick one) | |
| DB | **Neon Postgres** | Serverless Postgres, branching per environment |
| ORM | **Drizzle ORM + drizzle-kit** | SQL-like typed queries, generated migrations |
| Auth | **Better Auth** (Google provider, Drizzle adapter) | Self-hosted auth in your own DB [D-036] |
| Validation | **Zod** | Shared schemas for forms and server actions |
| Forms | React 19 `useActionState` for simple forms; **React Hook Form** + Zod resolver for complex ones (attendance review, project editor) | |
| Tables | **TanStack Table** (admin grids, attendance matrix) | |
| Dates | `date-fns` + `@date-fns/tz` (Asia/Kolkata) | |
| Email | **Resend + React Email** | Email templates as React components |
| PDF text | `unpdf` or `pdfjs-dist` (server-side text extraction) [Verify] | Attendance PDFs |
| Search / fuzzy | Postgres full-text + `pg_trgm` | No extra service |
| Jobs | **Vercel Cron** → a route handler protected by `CRON_SECRET` | |
| Analytics | **PostHog** (free tier) | Adoption is the success metric, so measure weekly actives and feature use. Identify by member ID only; no emails |
| Errors | **Sentry** (free tier) | |
| Tests | **Vitest** (unit + DB integration), **Playwright** (e2e) | |
| Tooling | **pnpm**, ESLint (next config) + Prettier, GitHub Actions | |
| Hosting | **Vercel** (Hobby; non-commercial use is fine) [Verify terms] | |

## 3. Folder layout [Proposed]
```
src/
  app/
    (auth)/sign-in, not-on-list, welcome
    (app)/                     ← signed-in shell (bottom nav on mobile, sidebar on desktop)
      page.tsx                 ← Home feed
      meets/ projects/ collab/ opportunities/ people/ resources/ tasks/ polls/
      events/ content/ learning/ notifications/ settings/ admin/
    api/auth/[...all]/route.ts ← Better Auth handler
    api/cron/daily/route.ts
    api/dev/sign-in-as/route.ts← 404 unless dev flag (tested)
  components/
    ui/                        ← shadcn primitives (restyled)
    brand/                     ← logo, illustrations, badge art, empty states
    shared/                    ← composed components (PersonChip, DeadlineBadge, …)
  features/<module>/           ← client components and view logic per module
  server/
    db/                        ← drizzle client, schema/, migrations/
    auth/                      ← better-auth config
    authz/                     ← permissions, tier, viewer, policies (see 03)
    data/<module>.ts           ← DAL: "server-only", takes viewer, enforces privacy
    actions/<module>.ts        ← "use server" actions built with action()
    services/                  ← notify(), email, badges, attendance parsing/matching
  lib/                         ← pure utils (dates, format, validation schemas)
tests/                         ← unit, integration (DB), e2e
drizzle.config.ts
```

## 4. Request and mutation pipeline
**Reads (Server Components):**
```ts
// app/(app)/meets/[id]/page.tsx
const viewer = await requireViewer();               // redirects to /sign-in if none
const meet = await getMeetForViewer(viewer, id);    // DAL: visibility + redaction
if (!meet) notFound();
```
**Writes (Server Actions)** through one wrapper [Proposed]:
```ts
export const submitExcuse = action(
  z.object({ recordId: z.string().uuid(), reason: z.string().trim().min(5).max(1000) }),
  async ({ recordId, reason }, { viewer, tx }) => {
    const rec = await tx.query.attendanceRecords.findFirst({ where: eq(attendanceRecords.id, recordId) });
    if (!rec || !policies.canSubmitExcuse(viewer, rec)) throw new ForbiddenError();
    await tx.update(attendanceRecords).set({ excuseStatus: "pending", excuseReason: reason, excuseSubmittedAt: new Date() })
      .where(eq(attendanceRecords.id, recordId));
    await audit(tx, viewer, "attendance.excuse_submit", "attendance_record", recordId);
    return { ok: true };
  },
  { revalidate: ["/meets"] },
);
```
`action()` does: Zod parse (field errors back to the form) → `requireViewer()` → run the handler in a **DB transaction** → map known errors (`ForbiddenError`, `NotFoundError`, `ConflictError`, validation) to `{ ok: false, error: { code, message, fieldErrors? } }` → log unknown errors to Sentry and return a generic message → revalidate → fire notifications after commit.

**Never:** query the DB from components, trust IDs/roles from the client, or return raw DB errors.

## 5. Database practices
- Migrations: `drizzle-kit generate` → review the SQL → commit → `drizzle-kit migrate` in CI/deploy (or manually for production, with a checklist). **Never auto-migrate on app boot.**
- Use a Neon driver that supports **interactive transactions** (Neon serverless WebSocket `Pool`, or `node-postgres` on Node runtime) [Verify the current Drizzle + Neon recommendation]. The old app used `neon-http`, which can't do them.
- Environments: `production` branch, a `preview` branch (or a branch per PR), and a `dev` branch (or local Postgres/PGlite) per developer. Seed only non-production.
- Unique constraints and FKs carry real business rules (one vote per poll, one attendance record per meet per member); test them.

## 6. Rendering and caching
- Signed-in pages are personalised, so render them dynamically per request. Never cache per-user data in a shared cache.
- After mutations, `revalidatePath`/`revalidateTag` for affected routes. Use optimistic UI (`useOptimistic`) for votes, reactions, saves and status toggles, which makes the app feel fast on phones.
- Check the current Next.js caching model (Cache Components / `"use cache"`) in the installed version's docs before using it [Verify].

## 7. Testing strategy
| Level | What | Tool |
|---|---|---|
| Unit | `deriveTier`, permission matrix (03 §9), policies, attendance parsers (fixtures from real PDFs/text), matcher, results math, validation | Vitest |
| Integration | DAL privacy tests per tier against a real Postgres (PGlite or a Neon test branch), escalation invariants, unique constraints, import commit idempotency | Vitest + Drizzle |
| E2E | Dev-login per persona; sign-in gating; 1st year blocked from admin; vote; import → review → commit; mobile viewport runs | Playwright |
| CI gate | typecheck, lint (no `any`), unit, integration, build. E2E on main and PRs touching auth/authz | GitHub Actions |

## 8. Environment variables (`.env.example`)
```
DATABASE_URL=                 # pooled
DATABASE_URL_DIRECT=          # migrations
BETTER_AUTH_SECRET=
BETTER_AUTH_URL=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
RESEND_API_KEY=
EMAIL_FROM="AIMS <hello@your-domain>"
CRON_SECRET=
NEXT_PUBLIC_POSTHOG_KEY=
NEXT_PUBLIC_POSTHOG_HOST=
SENTRY_DSN=
ENABLE_DEV_LOGIN=false        # true only in local .env
```

## 9. Performance budget (mobile-first)
- Interactive in under 2.5 s on a mid-range Android over 4G; JS per route kept small. Prefer Server Components and push `"use client"` to the leaves.
- No smooth-scroll hijacking library, no full-screen splash, no parallax (the old app had all three). See 08 for motion rules.
- Images through `next/image`; fonts through `next/font` (max 2 families).
