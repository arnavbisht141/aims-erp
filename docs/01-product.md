# 01. Product

## 1. The problem
AIMS runs on a pile of tools that don't talk to each other:
- **WhatsApp groups:** announcements, tasks and links get buried in chat.
- **Google Sheets:** attendance and junior tracking. Overwrites, no history, bad on phones, no privacy control.
- **Google Forms:** a new form for every small decision; results orphaned in sheets.
- **Scattered links:** good resources and opportunities shared once and lost.
- **No way to find people:** a 1st year who wants to build a RAG side-project has no idea which 2nd year knows LangChain.

## 2. The product
**AIMS Workspace**: one private, mobile-friendly web app where members show up every week to:
- check what meets are coming and whether they attended
- find teammates and join projects
- catch internships and hackathons before the deadline
- see what's assigned to them (tasks, learning)
- vote, read announcements, and see the society's work showcased

The council and the tech admin also use it to run the society: schedule meets, import attendance, approve projects, assign work, manage roles.

## 3. Success = adoption [Confirmed D-003]
If members don't open it, nothing else matters. Every feature should answer: *"Why would a 1st year open this on a Tuesday?"*

Target metrics [Proposed], tracked with product analytics:
- 70%+ of active members sign in at least weekly by week 4 after launch.
- 100% of meets have attendance recorded in-app (no parallel sheet).
- A new member goes from "Sign in with Google" to a completed profile in under 2 minutes on a phone.
- Median time to record a meet's attendance (import + review) under 3 minutes.

## 4. Users [Confirmed D-004, D-009–D-012, D-029]

| Who | Count (approx.) [Open A6] | What they want from the app |
|---|---|---|
| **1st years** (tier: Member) | largest group | Know what's happening, learn, find a project to join, show off their profile, catch opportunities |
| **2nd years** (tier: Core, title "Co-head") | | Do the work: run projects, help with meets, recruit teammates, track 1st years' learning |
| **3rd years** (tier: Council) | | Run the society: meets, attendance, approvals, roles, polls, announcements |
| **4th years + alumni** (tier: Honorable) | | Stay connected, mentor projects, post opportunities, see everything. Advisory only. |
| **Tech admin** (flag, any year) | 1–2 people | Keep the platform running: allowlist, overrides, imports, handover |
| **Specific-role holders** | a few | Attendance manager, reel manager, etc.: extra powers for one job |

## 5. Scope for launch [Confirmed D-007, D-026, D-034, D-027]
Single launch with **all** of these, target **late February 2027**, on free tiers only [D-025, D-027]:

| Module | Spec |
|---|---|
| Sign-in and onboarding (Google, allowlist) | [04-auth-sso.md](04-auth-sso.md) |
| People directory and profiles | [modules/01-people.md](modules/01-people.md) |
| Meets and attendance (with report/text import) | [modules/02-meets-attendance.md](modules/02-meets-attendance.md) |
| Projects + collab board (find teammates) | [modules/03-projects-collabs.md](modules/03-projects-collabs.md) |
| Opportunities | [modules/04-opportunities.md](modules/04-opportunities.md) |
| Resources library | [modules/05-resources.md](modules/05-resources.md) |
| Tasks and comments | [modules/06-tasks-comments.md](modules/06-tasks-comments.md) |
| Polls and decision records | [modules/07-polls.md](modules/07-polls.md) |
| Learning progress (1st years) | [modules/08-learning-progress.md](modules/08-learning-progress.md) |
| Announcements, events, content calendar, minutes | [modules/09-announcements-events-content.md](modules/09-announcements-events-content.md) |
| Notifications (in-app + email) and badges | [modules/10-notifications-badges.md](modules/10-notifications-badges.md) |
| Admin console (members, roles, imports, audit, settings) | [modules/11-admin-console.md](modules/11-admin-console.md) |

This is a lot for one developer in about 8 weeks. The build plan orders modules so the most valuable ones land first and has an explicit cut list ([10-build-plan.md](10-build-plan.md)).

## 6. Product principles
1. **Fun, informal, adoption-first** [D-003]: playful copy and moments, but fast and clean. Fun comes from tone, graphics and celebration, not clutter.
2. **Light gamification only** [D-008, D-028]: badges and celebrations. **No leaderboards, no points, no streaks.**
3. **Mobile browser first** [D-024]: a native app comes later. Admin-heavy flows (attendance review, imports) may be desktop-leaning but must still work on a phone.
4. **Professional and non-slop** [D-040]: it should look like a well-designed product, not a template or an AI-generated dashboard.
5. **Privacy where it matters** [D-015, D-030]: members see each other's contact details and profiles, but attendance, learning progress, poll ballots and excuse reasons follow the rules in [03-rbac.md](03-rbac.md).
6. **Link out, don't re-host** [Proposed]: docs, slides and recordings live in Google Drive; the app stores links. No file storage in v1 except small images if needed.
7. **Boring to maintain** [D-032]: one app, one language, one database, documented handover.

## 7. Non-goals (v1)
- Chat / DMs (WhatsApp stays for chatter; the app holds structured information).
- Native mobile app or push notifications [D-023, D-024].
- Leaderboards, points, streaks [D-008].
- Partner/sponsor CRM: "collaborations" means members teaming up, not outside companies [D-020].
- Built-in OCR or AI parsing: the team handles OCR externally; the app accepts text [D-019].
- Multi-tenancy (other societies), public sign-up, password accounts.
- Scraping or auto-importing opportunities, LeetCode stats and the like.
- Budget/finance tracking.
