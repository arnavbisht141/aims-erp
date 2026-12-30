# Module: Notifications and badges

## 1. Notifications [Confirmed D-023: in-app inbox + email; no push in v1]

### In-app inbox
- A bell icon with an unread count. Clicking a notification deep-links to the thing and marks it read. "Mark all read".
- `notifications` table: recipient, type, title, body, link, `readAt`, `createdAt`, plus optional `actorId` and entity reference.
- Keep 90 days [Proposed].

### Email
- Sent with **Resend + React Email** from a society domain (domain [Open E5]; until then the Resend test domain in dev only) [Verify free-tier limits].
- **Immediate email** only for important events. **Daily digest** for everything else, sent by one **Vercel Cron** job per day (Hobby plan cron is limited to daily [Verify]).
- Members can switch email per category on/off in settings (in-app always on).

### Event → channel table [Proposed]
| Event | In-app | Email |
|---|:-:|:-:|
| You were assigned a task / learning item | ✅ | digest |
| Join request on your project / your request decided | ✅ | immediate |
| Project proposal decided (to proposer); new proposal (to council) | ✅ | immediate / digest |
| Meet scheduled in your audience | ✅ | GBM: immediate; others: digest |
| You were marked absent → "tell us why" | ✅ | digest |
| Excuse decided | ✅ | — |
| Saved opportunity closing in 3 days / 1 day | ✅ | digest |
| Someone is interested in your collab post | ✅ | immediate |
| Important announcement | ✅ | immediate |
| Poll you can vote in / results are in | ✅ | — |
| @mention in a comment | ✅ | digest |
| Badge earned | ✅ (with celebration) | — |
| Role granted/revoked to you | ✅ | immediate |

### Implementation notes
- A single `notify(recipients, event)` service called inside mutations (after commit). The email decision lives in one place.
- The digest cron is idempotent (it records `digestSentAt` per member per day). Protect the route with `CRON_SECRET`.
- The same cron runs daily housekeeping: expire collab posts, mark opportunities expired, flip graduated members to alumni, award threshold badges, remind about expiring role grants.

## 2. Badges [Confirmed D-008, D-028]
**Light gamification:** badges and celebrations only. **No points, no levels, no streaks, no leaderboards.**

### Badge definition
key, name, description, artwork (an illustration/sticker; see design system), category (`attendance` · `contribution` · `achievement` · `special`), `kind` (`auto` · `manual`), and the auto rule's parameters.

### Starter catalogue [Proposed; council can edit]
| Badge | Rule |
|---|---|
| First Steps | completed onboarding profile |
| Showed Up · 5 / 10 / 25 / 50 | attended N meets (lifetime; never streaks) |
| Shipped It | member of a project marked completed |
| Builder ×3 | 3 completed projects |
| Mentor | mentor on a completed project |
| Curator | 5 published resources |
| Scout | 5 opportunities posted (not hidden) |
| Team Player | accepted into 3 projects via join requests |
| Volunteer | volunteered for an event slot |
| Got the Internship | opportunity application marked `selected` (type internship/job) |
| Hackathon Winner | application `selected` on a hackathon/competition |
| Special (council-awarded) | free-form name + message, e.g. "MVP of TechFest 2027" |

### Rules
- Auto badges are awarded right after the triggering mutation, plus nightly reconciliation in the cron. Awarding is idempotent (unique on member + badge [+ level]).
- A manual badge needs `badge.award` (council) and an award message. It is audited.
- Badges show on profiles (a grid with artwork) and are celebrated once with a modal or confetti moment the next time the member opens the app.
- Never derive public badges from private data in a way that leaks it. "Showed Up · 25" reveals a count but not a percentage or any absences. This is acceptable because members choose to show off badges [Proposed; confirm with the PO under Open D2].
