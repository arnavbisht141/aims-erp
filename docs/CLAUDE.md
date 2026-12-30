# CLAUDE.md: AIMS Workspace

> Copy this file to the root of the new repository. Paths below assume the handoff pack lives in `docs/`.

## What this is
A private web app for the AIMS society at DTU (about 200 members). Full context is in `docs/README.md`. Product decisions are in `docs/decisions.md`; cite their IDs (e.g. `D-015`) in PR descriptions and in comments where a rule is non-obvious.

## Who you are working with
Arnav is the **only developer** and the product owner. He wants to **learn** the stack while building, so:
- When you introduce a pattern or library, say in 2–3 sentences *why* it is used and what the alternative was.
- Prefer the idiomatic, current way to do things in the chosen stack over clever shortcuts.
- Keep the system small enough that one student can maintain it and hand it over each year.

## Stack (see docs/07-architecture.md)
Next.js (App Router, Server Components, Server Actions) · TypeScript strict · Tailwind CSS v4 · shadcn/ui · Motion · Drizzle ORM + drizzle-kit migrations · Neon Postgres · Better Auth (Google only) · Zod · Resend + React Email · Vercel (hosting + cron) · Vitest · Playwright · PostHog · Sentry.
Before using any of these, **check the installed version's docs**. APIs change; the notes in `docs/` may be out of date (items marked [Verify]).

## Non-negotiables
1. **The server is the only source of truth.** No client-side domain store, no seed data in the browser, no "demo mode" state. Client state is UI state only.
2. **Every read and write goes through the data access layer** (`src/server/data/*`, marked `server-only`), which takes the viewer and enforces `docs/03-rbac.md`. Components and actions never call `db` directly. Never send data to the browser and hide it in the UI.
3. **Every mutation** = Zod parse → `requireViewer()` → permission/policy check → DB transaction → audit log (for sensitive actions) → revalidate. Use the shared `action()` wrapper.
4. **Authorisation lives in one place** (`src/server/authz/`). Permission keys are code constants; tiers and specific roles map to them. No inline `tier === "council"` checks in features.
5. **No auth backdoors.** Dev-only sign-in helpers must be impossible in production (env-gated *and* covered by a test that asserts they 404 in production config). No shared passwords. No "default to admin".
6. **Privacy rules in docs/03-rbac.md §5 are tested.** Every DAL function that returns personal data has a privacy test per tier.
7. **Migrations are explicit** (`drizzle-kit generate` + `migrate`). Never auto-migrate or auto-seed on app start. Seed data is fictional (`@example.com`) and runs only via `pnpm db:seed` against a non-production DB.
8. **Mobile browser first.** Every screen must work one-handed at 390px wide. Check it before calling a UI task done.
9. **Design quality bar:** follow `docs/08-design-system.md`, including the anti-slop list. If design skills such as `frontend-design` or `impeccable` are available, use them for UI work.
10. **No `any`**, no disabled lint rules without a comment. CI runs typecheck, lint, unit and e2e tests on every PR.

## Workflow
- Work milestone by milestone from `docs/10-build-plan.md`. Each milestone ends deployable.
- Small PRs on feature branches; never push to `main` directly.
- When a product question isn't answered in `docs/`, check `docs/11-open-questions.md`, build the stated default, and list the assumption in the PR.
- When behaviour changes a documented rule, update the doc in the same PR. Docs must never claim something works that isn't built and tested.
- Dates are shown in `Asia/Kolkata`, stored as UTC `timestamptz`.

## Commands (fill in once scaffolded)
```
pnpm dev | pnpm build | pnpm typecheck | pnpm lint | pnpm test | pnpm test:e2e
pnpm db:generate | pnpm db:migrate | pnpm db:seed | pnpm db:studio
```
