# 10. Build Plan

**Constraints:** one developer [D-038], free tiers [D-025], single launch with all modules targeted for **late February 2027** [D-027], RBAC and SSO must work flawlessly [D-040].

**Honest assessment:** 13 functional areas in about 8 weeks, solo, is tight. The plan puts the highest-value modules first and keeps each milestone deployable, so launch can happen with whatever is done. Events, the content calendar, minutes and automatic badges are **stretch** items. Decide at the mid-point check (31 Jan) whether they ship at launch or in a release about two weeks later.

Every milestone ends with: deployed to production URL · tests green · docs updated · a 15-minute self-review on a real phone.

---

### M0 · Foundations (29 Dec – 3 Jan)
- Scaffold Next.js + TS strict + Tailwind v4 + shadcn/ui; ESLint/Prettier; Vitest; Playwright; GitHub Actions CI (typecheck, lint, test, build).
- Neon project (prod + dev branches), Drizzle setup, first migration, seed script skeleton.
- Vercel project (production + previews), Sentry, PostHog.
- Create the **society-owned Google account** and put the Google Cloud, Vercel, Neon and GitHub ownership there (04 §6).
- **Gate:** "hello" page deployed via CI on a push to `main`; migration runs against Neon.
- *Learn:* App Router basics, Drizzle schema → migration flow, CI.

### M1 · Auth + RBAC foundation (4 – 10 Jan) ← most important
- Better Auth with Google; `members`, `member_emails`, `access_requests`, `role_definitions`, `member_roles`, `audit_log`, `settings`.
- Allowlist enforced in the user/session creation hooks; not-on-list page; request access.
- `deriveTier`, permissions catalogue, `getViewer()`, `can()`, policies, DAL + `action()` wrapper patterns.
- `pnpm admin:bootstrap`; tech-admin member CSV import (dry run + commit); dev persona login (env-gated + 404 test).
- Tests: tier boundaries, the full permission matrix (03 §4), escalation invariants (03 §7), dev-login-404, e2e "not allowlisted is rejected".
- **Gate:** you and a test friend sign in with real Google on production; a non-listed account is refused; all RBAC tests pass.
- *Learn:* OAuth flow, sessions and cookies, authorisation design, server-only modules.

### M2 · Design system, shell, onboarding, people (11 – 17 Jan)
- Pick brand: accent colour, display font, illustration direction (08 §4–5) [Open D5].
- Tokens (light/dark), core components (08 §8), bottom nav + sidebar, Home skeleton (08 §6), empty/loading/error/"not for you" states.
- Onboarding `/welcome` (04 §5); profile view/edit; People directory with search and filters.
- **Gate:** onboarding finished in under 2 min on a phone; directory privacy test (no attendance/progress fields).
- *Learn:* design tokens, Tailwind v4 theming, accessible components, `next/font`, responsive layout.

### M3 · Meets and attendance (18 – 31 Jan) ← the original pain point
- Meets CRUD, audience rules, Up-next on Home, `.ics`/Google Calendar links.
- Import pipeline: free-text parser → matcher (email → roll no → alias → name → trigram) → review UI → commit (transaction, aliases, audit). Meet-extension PDF parser **once a sample PDF arrives** [Open D7].
- Manual marking with bulk + Undo; excuses (submit/review, visibility rules); member and meet stats; past-attendance CSV migration.
- **Gate:** the 60-name messy-list test from module 02 §8; privacy tests for each tier; idempotent re-import.
- **Mid-point check (31 Jan):** compare progress to this plan. Decide what moves after launch.
- *Learn:* parsing, fuzzy matching, `pg_trgm`, transactions, complex forms (React Hook Form), TanStack Table.

### M4 · Projects + collab board (1 – 7 Feb)
- Proposal → approval, teams, open roles, join requests, updates, milestones, completion → showcase gallery; collab posts, "I'm interested", skill-overlap suggestions; project migration import.
- **Gate:** module 03 acceptance criteria.
- *Learn:* state machines, optimistic UI, image handling for covers.

### M5 · Opportunities, resources, learning (8 – 14 Feb)
- Opportunities with saves, deadlines, looking-for-team link, application tracking.
- Resources library (rebuild of the prototype's best module) with review and assignment.
- Learning progress views for 1st years and core/council.
- **Gate:** modules 04, 05, 08 acceptance criteria.

### M6 · Tasks, polls, announcements, notifications (15 – 21 Feb)
- Tasks + comments (+ @mentions), polls with visibility rules and decision records, announcements with reactions.
- Notification service, inbox, Resend email templates, daily Vercel Cron (digest, reminders, housekeeping), notification preferences.
- **Gate:** the digest is idempotent; the full notification table (module 10 §1) is wired.

### M7 · Stretch: events, content calendar, minutes, badges (in parallel with M8 if time allows)
- Minimal versions per module 09 and badges per module 10 §2 (manual badges first, then auto rules).

### M8 · Hardening, beta, launch (22 – 28 Feb)
- Security pass (04 §9 checklist; try to call every council action as a 1st year), privacy test review, `npm audit`, rate limits.
- Performance on a low-end Android (08 §7, 07 §9); accessibility pass on key flows.
- Real data: import the member list [D-033], past attendance, ongoing projects. Bootstrap tech admins.
- **Council beta** for 3–4 days, then fix the top issues.
- Launch at a GBM: live demo, QR to the sign-in page, onboarding in the room.
- Write `docs/handover.md` (04 §6).

## Cut list (in order, if behind)
1. Content calendar → post-launch.
2. Events / volunteer slots → post-launch (keep using meets).
3. Auto badges → manual badges only at launch.
4. Minutes → links-only field on meets.
5. ⌘K command palette, link previews, @mentions.

**Never cut:** RBAC/SSO quality, privacy tests, attendance import, projects/collab, opportunities, mobile polish of Home.

## After launch
Weekly adoption review in PostHog (weekly actives by tier, top features, drop-off in onboarding). Then a "what would make you open this more?" poll inside the app itself.
