# 09. Lessons Learned from the First Attempt

Repo `aims-erp`, Oct–Dec 2026. Final state on `role-system-and-login`: 26 passing unit tests, clean typecheck, 76 lint errors, and **an app whose screens never read or wrote the real database**.

## What went wrong, and the rule that prevents it

| # | What happened | Rule for the rebuild |
|---|---|---|
| 1 | **The prototype became the product.** Every screen ran on a client-side reducer seeded from `seed.ts`, saved in `sessionStorage`. A Drizzle schema, session auth and full server actions were added *beside* it, but no page ever imported them. There were two sources of truth, and neither was real. | The server and DB are the only source of truth from commit one. No client domain store. Seed data is for the dev DB only. |
| 2 | **Auth backdoors shipped as "convenience":** a universal password `aims2026`, plaintext `password_hash`, a "Google SSO" that verified nothing and defaulted unknown emails to the admin, and public server actions to log in as anyone or list every account. | Google-only via Better Auth; allowlist enforced in auth hooks. Dev login is env-gated and **tested to 404 in production**. Every server action is public HTTP, so treat it that way. |
| 3 | **The role model churned three times:** `junior/member/senior/admin` → `+attendance_manager` → `member/co_head/upper_council/admin/alumni + capabilities`. The DB enum ended up with 8 mixed values. Deprecated aliases (`role` = `tier`) and "legacy adapters" rebuilt auth contexts **without capabilities**, so an attendance keeper didn't get the admin nav. | Design RBAC once ([03-rbac.md](03-rbac.md)) before features. Permissions are code constants, tiers and roles map to them, one `can()`, and a table-driven matrix test. No aliases. |
| 4 | **Seniority rule reversed late.** The old docs insisted "academic year ≠ role"; the product owner's actual model is year-based [D-004, D-010]. | Elicit the real org structure first. The tier is computed from `gradYear`. |
| 5 | **Authorization gaps in server code:** `getMembers` and `getAttendanceSessions` had no auth check; attendance actions used `requireLead()` and ignored the capability system; no Zod at boundaries despite the docs requiring it. | A DAL that always takes the viewer, an `action()` wrapper that forces validation + viewer + transaction, and a test that every action uses the wrapper. |
| 6 | **The DB layer did too much magic:** auto-ran raw DDL on boot, auto-seeded on every start (violating "never seed production"), silently fell back from Neon to PGlite to in-memory, used `neon-http` (no interactive transactions), and Neon mode never ran migrations. | Explicit drizzle-kit migrations; explicit seed script; fail loudly if the DB is misconfigured; a transaction-capable driver. |
| 7 | **Docs drifted from code.** Ten docs marked things `[Implemented]` that weren't wired up, test counts were wrong, a roadmap block was duplicated, and both Clerk and a home-grown session system were described as "the" auth. | Few docs, updated in the same PR as the code. Status reflects tests, not intentions. |
| 8 | **Two developers built in two directions.** The `dev` branch replaced Drizzle with a FastAPI + SQLAlchemy backend on Render while `role-system-and-login` extended the Next.js monolith. Neither knew which was canonical. | One decision log ([decisions.md](decisions.md)); record a decision before building on it. (Now a solo project [D-038].) |
| 9 | **Heavy motion:** a full-screen splash, the Lenis smooth-scroll library, parallax, and about 25 keyframe animations. It looked impressive on a laptop and was heavy on phones. | Motion budget and rules in [08-design-system.md §7](08-design-system.md). |
| 10 | **`any` everywhere** in the DB and auth code (76 lint errors). Type safety was lost exactly where it matters. | Lint is a CI gate from day one. |
| 11 | **Raw error messages returned to the client** on login failure. | Friendly generic messages; details to logs/Sentry. |
| 12 | **The scope grew without a plan.** The prototype's 6 areas became 13 in elicitation. | The build plan has a cut list and a mid-point check ([10-build-plan.md](10-build-plan.md)). |

## What was good and is worth carrying over
**Product and privacy thinking**
- Attendance and learning progress are never shown on profiles or in the directory.
- Pending resource suggestions are visible only to the submitter and reviewers.
- Poll results visibility modes (`always` / `after_vote` / `after_close`), managers always see counts, closed polls show a decision record with the outcome text.
- Votes are final, one per person, enforced at the DB level (unique index).
- A resource's publication status is kept separate from a person's progress on it.
- The time-bound, revocable capability idea (now "specific roles").
- The audit log table and the unique constraints (one vote per poll per member, one attendance record per meet per member).

**From the FastAPI `dev` branch** (`reference/fastapi-dev-branch/`)
- **Privacy filtering as a single tested boundary** (`snapshot.py` docstring) and per-role privacy tests (`test_privacy.py`). Port this test style to the DAL.
- Session tokens stored **hashed** (SHA-256) in the DB, so a DB leak doesn't leak sessions. (Check how Better Auth stores them [Verify].)
- Timing-safe login and one error message for both failure cases; per-client sign-in rate limiting; demo login disabled by config and by `environment == production`.
- Ballot pseudonymisation with an HMAC (`voter-<hash>`).
- Origin check on state-changing requests (Next.js Server Actions have this built in).

**UX patterns that worked** (product owner: resources and similar views "work decent")
- Resource library: search + type + topic + "Assigned to me" filters that combine, a live result count, "Clear filters", a reviewer banner ("3 suggestions waiting for review"), and a suggest dialog with validation.
- "Mark everyone present" with an **Undo** toast instead of a confirm dialog.
- Task tabs (assigned / created / all) and sorting (in progress → to do → done, then due date).
- Friendly, specific validation and toast copy (see the module specs).
- Fixed locale and time zone formatting (`en-GB`, `Asia/Kolkata`) so server and client render identically (`reference/prototype-nextjs/lib-formatters.ts`).
- Pure, tested selector functions for derived numbers (`lib-selectors.ts`: progress %, attendance counts, poll results with ties).
- The "access restricted" state rendered politely for direct URL visits.

## Reference files (in `reference/`)
| File | Why it's there | Caveat |
|---|---|---|
| `prototype-nextjs/lib-selectors.ts` | Derived-data logic (progress, attendance counts, poll results, task sorting, filters) | Operates on an in-memory `DemoData`; rewrite as SQL/DAL plus pure helpers |
| `prototype-nextjs/lib-validation.ts` | Validation rules and **user-facing error copy** | Rewrite as Zod schemas |
| `prototype-nextjs/lib-formatters.ts` | IST date formatting, initials, pluralise, labels | Labels use old tier names |
| `prototype-nextjs/lib-permissions.ts` | The old two-axis model, poll visibility logic | **Outdated tiers**; for comparison only |
| `prototype-nextjs/types-index.ts` | Old domain types | Superseded by [06-data-model.md](06-data-model.md) |
| `prototype-nextjs/db-schema.ts` | Old Drizzle schema | See 06 §9 for the diff |
| `prototype-nextjs/data-seed.ts` | Fictional cast (13 people, resources, polls, tasks…) for dev seeding | Fictional only; re-map tiers via grad year |
| `fastapi-dev-branch/permissions.py`, `snapshot.py` | The privacy boundary design | Old roles |
| `fastapi-dev-branch/test_privacy.py`, `test_auth.py` | Test style for privacy and auth | Python; port the *cases* |
| `fastapi-dev-branch/security.py`, `router-auth.py` | Hashing, timing-safe login, rate limiting, demo-login gating | Passwords are gone in the rebuild; the patterns still apply |
