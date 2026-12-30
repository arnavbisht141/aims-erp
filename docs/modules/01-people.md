# Module: People directory and profiles

**Why members open it:** to find who knows what ("who here does CV?"), to look up a teammate's GitHub, to show off their own profile and badges.

## Rules
- All signed-in members can browse everyone [D-022, D-030]. Visible fields: see [03-rbac.md §5.1](../03-rbac.md).
- A profile shows: photo, name, pronouns, tier chip (Honorable gets a distinct treatment), title (e.g. "Co-head"), year, bio, skills, interests, handles, contact (email, roll number, phone if opted in), **badges**, **projects** (current and showcased), "Open to collaborate" indicator, and specific roles held (e.g. "Attendance manager").
- **Never shown:** attendance stats, learning progress, excuse reasons, votes.
- Members edit only their own profile; the tech admin can edit anyone's (audited).
- Grad year and tier are not self-editable.

## Directory UX [carried over from prototype, upgraded]
- Search across name, skills, interests and bio. Filters: year/tier, skill (multi), "open to collaborate".
- On mobile, a list of compact person rows (photo, name, title, top 3 skills). On desktop, a grid of cards.
- Tap a skill chip anywhere to see everyone with that skill.
- Copy-to-clipboard and `mailto:`/`https://wa.me/` quick actions on contact fields.

## Validation [from `reference/prototype-nextjs/lib-validation.ts`]
- Name required (not whitespace). Bio optional but nudged ("Add a short bio so others know what you work on").
- At least one skill (nudge at onboarding, required on save) [carried over].
- Skills and interests: trimmed, deduplicated case-insensitively, max ~15 each [Proposed].
- Handle URLs must be `http(s)` with a real hostname; known platforms get an icon.
- Phone: E.164-ish, Indian numbers default `+91`; `phoneVisible` defaults false.

## Acceptance criteria
- A 1st year can find "everyone who knows PyTorch and is open to collaborate" in two taps on a phone.
- Profile pages contain no attendance or progress data (asserted in a privacy test on the profile DAL).
- Editing own profile updates the directory immediately; editing someone else's returns 403 unless tech admin.
