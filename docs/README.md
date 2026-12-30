# AIMS Workspace: Rebuild Handoff Pack

This folder is everything worth keeping from the first attempt at the AIMS internal platform (repo `aims-erp`, Oct–Dec 2026). The **code** of that attempt is being abandoned: it started as a click-through prototype, then had a database, a role system and a separate FastAPI backend bolted on in different directions until nothing was wired together. The **thinking** is kept: requirements gathered from the product owner, business rules, privacy rules, data model, design direction and a list of mistakes not to repeat.

**Build the new app from these documents, not from the old code.**

---

## What we are building (30-second version)

A private web app for **AIMS (AI & ML Society, Delhi Technological University)**, about 200 members. It replaces WhatsApp threads, Google Sheets and Google Forms for running the society: meets and attendance, projects and finding teammates, opportunities, tasks, resources, polls, announcements, events and the social-media content calendar.

- **Who can do what depends on academic year.** 1st years have minimum access, 2nd years do the work, 3rd years are the council and run things, and 4th years plus alumni are honoured advisers. A tech-admin flag sits on top, and extra "specific roles" (attendance manager, reel manager and so on) can be granted to anyone.
- **Sign-in is Google only**, for emails the society has added to an allowlist.
- **It must look professional and clean, not AI-generated ("non-slop"), fun for Gen Z, and work very well in a phone browser.** Adoption is the whole point: if members don't open it weekly, it has failed.
- **One developer (Arnav) builds and owns it**, and also wants to learn the most relevant modern stack doing so. Each year's tech team inherits it.

---

## Reading order

| # | File | Read when |
|---|---|---|
| 0 | [CLAUDE.md](CLAUDE.md) | **First.** Rules for the coding agent. Copy it to the new repo root. |
| 1 | [01-product.md](01-product.md) | Before anything: goals, users, scope, non-goals, tone |
| 2 | [02-glossary.md](02-glossary.md) | Domain words used everywhere (tier, meet, collab post…) |
| 3 | [03-rbac.md](03-rbac.md) | **Critical.** Tiers, specific roles, permission catalogue, privacy rules, enforcement design, required tests |
| 4 | [04-auth-sso.md](04-auth-sso.md) | **Critical.** Google sign-in, allowlist, onboarding, sessions, tech-admin bootstrap and handover |
| 5 | [modules/](modules/) | One spec per feature module, with business rules and acceptance criteria |
| 6 | [06-data-model.md](06-data-model.md) | Database schema for the whole app |
| 7 | [07-architecture.md](07-architecture.md) | Stack, folder layout, request/mutation pipeline, testing, environments |
| 8 | [08-design-system.md](08-design-system.md) | Visual and UX direction, anti-slop rules, mobile patterns, motion, voice |
| 9 | [09-lessons-learned.md](09-lessons-learned.md) | What went wrong last time and what is worth keeping |
| 10 | [10-build-plan.md](10-build-plan.md) | Milestones (about 8 weeks), acceptance gates, cut list |
| 11 | [11-open-questions.md](11-open-questions.md) | Things the product owner still has to answer |
| 12 | [12-build-status.md](12-build-status.md) | **What is actually built**, the defaults in effect, deviations and follow-ups |
| — | [handover.md](handover.md) | The yearly tech handover checklist |
| — | [decisions.md](decisions.md) | Every product decision with ID, date and source. Cite these IDs in code comments and PRs. |
| — | [reference/](reference/) | Selected old source files (business logic, privacy tests). Read for ideas; do not copy blindly. |

## How to start the new session

1. Create the new repo and copy this folder into it as `docs/` (or keep it as `export/`, but then fix the paths in `CLAUDE.md`).
2. Copy `CLAUDE.md` to the repo root.
3. Start Claude Code in the new repo with a prompt like:

   > Read CLAUDE.md and docs/README.md, then docs/10-build-plan.md. We're starting Milestone 0. Before writing code, check the current versions and docs of Next.js, Better Auth, Drizzle and Neon (my notes may be out of date), then propose the exact setup steps and wait for my go-ahead.

## Status markers used in these docs

- **[Confirmed]**: decided by the product owner; a decision ID is given.
- **[Proposed]**: a design recommendation from the analysis. Fine to build unless the product owner objects.
- **[Open]**: needs an answer; see [11-open-questions.md](11-open-questions.md). Build behind a sensible default and flag it.
- **[Verify]**: an external fact (library API, free-tier limit) that was true when written and must be re-checked.

*Pack written 2026-12-28 from: the `aims-erp` repo (branches `role-system-and-login`, `dev`, `main`), its `docs/` folder, and seven rounds of requirements interviews with the product owner.*
