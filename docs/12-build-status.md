# 12. Build status

What is built, as of 30 Dec 2026, and every place the build took a default or deviated from the
module specs. The specs in `modules/` stay the requirements. This file says what actually exists.
Update it in the same PR as any change it describes.

**Verification at this point:**
- Typecheck, lint (zero warnings) and Prettier are clean.
- 574 unit and integration tests pass on PGlite, including the privacy test for each tier and each module.
- 63 Playwright tests pass at desktop and 390px widths.
- `next build` passes, with every app page partially prerendered.
- Migrations apply cleanly to an empty database and match the schema (`tests/integration/migrations.test.ts`).

## Built

| Area | Spec | Status |
|---|---|---|
| Auth and SSO | 04 | Google via Better Auth, allowlist, access requests, onboarding, 30-day sessions. Dev persona login is env-gated and 404s in production (tested). |
| RBAC | 03 | Tiers from grad year with IST rollover, overrides, specific roles with expiry, permission matrix and escalation invariants (tested cell by cell), object policies. |
| People | modules/01 | Directory, profiles, privacy per 03 §5.1, onboarding wizard, First Steps badge. |
| Meets and attendance | modules/02, 09 §4 | Meets with audiences, .ics, free-text and PDF import with matcher and review, manual marking with Undo, excuses, stats and CSV export, past-attendance import, minutes and doc links. |
| Projects and collab | modules/03 | Proposals and approval, teams, open roles, join requests, milestones, updates, showcase, deterministic covers, collab board with matching, project CSV import. |
| Opportunities | modules/04 | Posting with link preview and duplicate check, saves, application tracker with private details and public aggregates, moderation, wins. |
| Resources and learning | modules/05, 08 | Library with review queue, assignments to people or groups, learning checklist and 1st-year progress view. |
| Tasks, comments, polls | modules/06, 07 | Tasks with context links, comments that follow parent visibility with @mentions and moderation, polls with ballot privacy and decision records. |
| Announcements, events, content | modules/09 §1–3 | Feed with pins, important emails, reactions and wins. Events with volunteer slots. Content calendar. |
| Notifications and badges | modules/10 | In-app inbox, immediate emails and daily digest, preferences, auto and manual badges with a one-time celebration. |
| Admin console | modules/11 | Members and CSV import, access requests, overrides, roles, tech admins (last-admin invariant), audit log, settings, society health, handover checklist, badges. |
| Daily cron | modules/10, 11 | Saved-deadline reminders, digest, alumni flip, role-expiry and rollover notices, expired collab posts, notification cleanup, badge reconciliation. Every job is idempotent. |
| Home | 08 §6 | Up next, Needs you, For you, announcements and wins, "Run the society", badge celebration. |

## Open-question defaults in effect

| ID | Built as |
|---|---|
| D5 | Vermilion accent (`#C8401E` light, `#FF6B47` dark), Geist for UI and Bricolage Grotesque for display, an "A" mark with an accent dot, a gold ring for honorable. Badge art is drawn as stickers in code. **Needs PO sign-off.** |
| D7 | The free-text parser is complete. The Google Meet PDF parser is a heuristic, because no real export has been seen yet. Uploads are capped at 1 MB (Next's server-action body limit). The roll-number regex is a setting. |
| A11, A4 | Rollover is 1 Aug IST, automatic, with a heads-up notice from the cron. Alumni sign in with any allowlisted email. |
| B4 | Role grants default to expiring at the next rollover, shown as the inclusive last day. |
| C11 | No consequences and no "late" status. Present means at least max(10 min, 50% of the meet). Borderline durations wait for a reviewer. The excuse window is 7 days. |
| C12 | Events are minimal. They aren't linked to meets, because `meets.event_id` isn't in the data model. |
| C13 | The content pipeline has no approval step. Views are month and agenda, with no week view. Drag and drop works with a mouse; the status menu works everywhere. |
| C14 | Meet documents are links only. |
| C15 | Council and attendance managers create meets. Default audiences follow the meet type. |
| C16 | Projects are internal only. The council-only `isPublic` toggle is audited, but no public page exists yet. |
| C17 | Core members can create and assign tasks. |
| D2 | Showed Up levels (5, 10, 25, 50) appear on profiles as counts only. |

## Deviations and decisions taken during the build

- **Badges:**
  - Got the Internship and Hackathon Winner are awarded only when the member chooses to share the win (D-028). Research and fellowship outcomes get no badge.
  - Mentors get Mentor, not Shipped It.
  - Showed Up only awards levels above the highest one held.
- **Attendance extras:** people who were present but not expected are stored with `expected = false` and left out of stats. A member's join date for stats is `members.created_at`.
- **Alumni access:** alumni count as honorable, so they can see application lists and learning progress. They don't vote in "everyone" polls but do receive "everyone" announcements.
- **Polls:** a poll past `closes_at` reads as closed straight away. Voters get the "Results are in" notification only when someone closes it formally.
- **Opportunities:** hiding or reporting a post doesn't notify the poster, because there is no notification type for it yet.
- **Reused notification types:** alumni, expiry and rollover notices reuse `role.changed`. "Added to a project", "now a lead" and "is mentoring" reuse the `project.join_*` types.
- **Society health:** "weekly active" means `last_seen_at`, or a session refreshed, within 7 days.
- **Observability:** both are env-gated and send no personal data beyond an opaque member ID.
  - Errors: server errors go to Sentry's HTTP endpoint without the SDK. Browser errors are not captured.
  - Analytics: PostHog events are sent from the server, keyed by member ID. There's no client script.
- **Security headers:** a CSP limited to directives that need no nonces, so pages stay prerenderable, plus HSTS.
- **Dependency audit (`pnpm audit --prod`):** 2 high and 5 moderate findings, none affecting production.
  - `domutils`, through `@react-email/render`, only parses our own email templates. The fix is a new major version that `htmlparser2` 8 can't use.
  - `esbuild` affects only drizzle-kit's dev tooling.
  - Revisit when `@react-email/render` updates.

## Not built yet

- Turning minutes action items into tasks, and a Decisions index page (modules/09 §4).
- Comments on individual project updates. The visibility contract `canViewProjectUpdateById` exists, but there's no UI.
- A public showcase page (C16).
- The ⌘K command palette (cut list item 5).
- A download of the raw text from past imports.
- End-to-end tests for admin screens. Admin actions are covered by integration tests.

## Follow-ups (tech debt)

- **Contract functions:** let `canView<Entity>ById` accept an optional `q` (transaction), as `canViewEntity` in `data/comments.ts` already does.
  - Today, calling them inside an action reads outside the transaction.
  - On PGlite (tests and `pnpm db:local`) that call would hang.
- **Shared helpers:** move the repeated UUID check into `src/lib`, and move the pickers into `components/shared`. The pickers are `ConfirmButton`, `AudiencePicker`, `MemberPicker` and the date fields.
- **Ordering:** give project links and roles a `position` column. Today they are ordered by timestamps 1 ms apart.
- **Notification types:** add dedicated types for the reused notifications listed above.
