# CLAUDE.md: AIMS Workspace

## What this is
A private web app for the AIMS society at DTU (about 200 members). Full context is in `docs/README.md`. Product decisions are in `docs/decisions.md`; cite their IDs (e.g. `D-015`) in PR descriptions and in comments where a rule is non-obvious.

## Who you are working with
Arnav is the **only developer** and the product owner. He wants to **learn** the stack while building, so:
- When you introduce a pattern or library, say in 2–3 sentences *why* it is used and what the alternative was.
- Prefer the idiomatic, current way to do things in the chosen stack over clever shortcuts.
- Keep the system small enough that one student can maintain it and hand it over each year.

## Stack (see docs/07-architecture.md)
Next.js 16 (App Router, **Cache Components on**, Server Actions) · React 19 · TypeScript strict · Tailwind CSS v4 · Radix primitives (`radix-ui`) + vaul + sonner · Motion · Drizzle ORM + drizzle-kit · Postgres (Neon in prod, PGlite in tests) · Better Auth (Google only) · Zod 4 · Resend + `@react-email/render` · Vercel (hosting + cron) · Vitest · Playwright.
Before using any of these, **check the installed version's docs** (`node_modules/next/dist/docs/` for Next.js). APIs change.

## Non-negotiables
1. **The server is the only source of truth.** No client-side domain store, no seed data in the browser. Client state is UI state only.
2. **Every read and write goes through the DAL** (`src/server/data/*`, `server-only`), which takes the viewer and enforces `docs/03-rbac.md`. Components never import `@/server/db` (lint-enforced). Never send data to the browser and hide it in the UI.
3. **Every mutation** = Zod parse → viewer from session → permission/policy check → DB transaction → audit log (sensitive actions) → revalidate. Use `action()` from `src/server/actions/_action.ts` (`publicAction()` only for signed-out flows). `tests/unit/action-guard.test.ts` fails on unwrapped exports.
4. **Authorisation lives in `src/server/authz/`.** Permission keys are code constants (`permissions.ts`); tiers and specific roles map to them. Use `can()`, `assertCan()` and `policies.ts`. No inline `tier === "council"` checks in features (the one exception is a visibility rule the spec phrases by tier, kept inside the DAL).
5. **No auth backdoors.** The dev login 404s in production (tested). No shared passwords. No "default to admin".
6. **Privacy rules (03 §5) are tested** per tier for every DAL function returning personal data.
7. **Migrations are explicit** (`pnpm db:generate` + `pnpm db:migrate`). Never auto-migrate or auto-seed. Seed data is fictional (`@example.com`) via `pnpm db:seed`, never against production.
8. **Mobile first.** Every screen works one-handed at 390px. Tap targets ≥ 44px. Sheets, not modals, on phones.
9. **Design bar:** `docs/08-design-system.md`, including the anti-slop list. Use the tokens in `src/app/globals.css`; never hard-code colours.
10. **No `any`**, no disabled lint rules without a comment. CI runs typecheck, lint, unit/integration and e2e tests.

## Conventions as built
**Pages (Cache Components).** Anything that reads the session must sit inside `<Suspense>`. Pattern:
```tsx
export default function Page(props: PageProps<"/meets">) {
  return (<>
    <PageHeader title="Meets" />                       {/* static shell */}
    <Suspense fallback={<ListSkeleton />}><Content searchParams={props.searchParams} /></Suspense>
  </>);
}
async function Content({ searchParams }: { searchParams: Promise<SP> }) {
  const viewer = await requireViewer();               // redirects to /sign-in or /welcome
  const data = await listMeets(viewer, ...);          // DAL applies visibility + redaction
}
```
Permission-gated pages render `<NotForYou who="council and attendance managers" />` instead of crashing. Unknown ids → `notFound()`.

**DAL** (`src/server/data/<module>.ts`): exported functions take `viewer` first, return plain serialisable objects (no secrets, no fields the viewer may not see). Each module exports `canView<Entity>ById(viewer, id)` (used by comments). Use `db` from `@/server/db`; inside actions use `ctx.tx`, never the global `db` (on PGlite, in tests and `pnpm db:local`, a global read inside a transaction hangs; on Neon it silently reads outside the transaction). A correlated subquery in a **select list** must reference the outer table with `outer(col)` from `@/server/db/sql`: Drizzle drops table prefixes there in single-table selects, so a bare `${table.id}` binds to the inner table and returns wrong numbers.

**Actions** (`src/server/actions/<module>.ts`, `"use server"`): `export const doThing = action(zodSchema, async (input, { viewer, tx, now, afterCommit }) => {...})`. Throw `ForbiddenError` / `NotFoundError` / `ConflictError` / `ValidationError` from `@/server/errors` with friendly copy. Call `audit(tx, viewer.memberId, "thing.verb", "entity", id, { before, after })` for sensitive changes and `notify(tx, {...}, afterCommit)` for notifications. Client components call actions through `useAction()` (`src/lib/use-action.ts`). Pass `{ event: "module.verb" }` as the third argument to record a product-analytics event (member ID only).

**Validation copy** lives in Zod schemas (`src/lib/validation.ts`, `src/lib/schemas/*`), shared by forms and actions.

**UI kit**: `src/components/ui/*` (Button, Input/Textarea/Select, Field, Switch, Checkbox, Sheet, Dropdown, Avatar, Chip, StatusBadge, Card, PageHeader, EmptyState, Skeleton, LinkTabs, Segmented, ChipInput, ProgressRing, ListRow). Shared composites in `src/components/shared/*` (TierChip, PersonChip, DeadlineBadge, SearchInput, FilterChip/FilterRow/ResultCount, RichText, CopyButton, NotForYou). Lucide icons, 20px default. Dates via `src/lib/dates.ts` (IST, `en-GB`).

**Tests**: `tests/unit` (pure), `tests/integration` (PGlite: `createTestDb()`, `createCast()`, `viewerFor()`, `actAs()` in `tests/helpers`), `tests/e2e` (Playwright with the dev login). Test "today" is `NOW` = 30 Dec 2026. `tests/global-setup.ts` builds the schema once per run and each file boots PGlite from that snapshot; `tests/integration/migrations.test.ts` separately applies the real migrations. On Windows run vitest from PowerShell in `D:\Main_Files\Projects\aims-erp` (Git Bash's `/d/` path loads two vitest instances). E2E needs a migrated, seeded DB and runs against `next dev` on port 3100. `SCREENSHOTS=1 pnpm test:e2e screens --project=mobile` saves a 390px tour of every main screen to `test-results/screens/`.

**Layout gotcha**: a responsive grid needs a base column count (`grid grid-cols-1 sm:grid-cols-2`). Without it the phone layout gets an implicit `auto` column that grows to fit truncated text and scrolls sideways.

## Workflow
- Work milestone by milestone from `docs/10-build-plan.md`. Each milestone ends deployable.
- Small PRs on feature branches; never push to `main` directly.
- When a product question isn't answered in `docs/`, check `docs/11-open-questions.md`, build the stated default, and list the assumption in the PR.
- When behaviour changes a documented rule, update the doc in the same PR. Docs must never claim something works that isn't built and tested.
- Dates are shown in `Asia/Kolkata`, stored as UTC `timestamptz`.

## Commands
```
pnpm dev | pnpm build | pnpm typecheck | pnpm lint | pnpm test | pnpm test:e2e
pnpm db:generate | pnpm db:migrate | pnpm db:seed [--reset] [--yes] | pnpm db:studio
pnpm db:local        # zero-install local Postgres (PGlite) on 127.0.0.1:5433, data in .pglite/dev
pnpm admin:bootstrap <email> "<name>" <gradYear>
```
