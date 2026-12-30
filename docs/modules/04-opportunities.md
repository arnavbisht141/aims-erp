# Module: Opportunities

**Why members open it:** "is there an internship or hackathon I'm missing?" Deadline reminders give a reason to come back weekly.

> In the old prototype, opportunities were only a resource **type** (`opportunity`, `competition`) inside the Resources library. In the rebuild they are their own module. Seed or migrate any old opportunity-type resources here.

## Fields [Confirmed D-021; fields Proposed]
| Field | Notes |
|---|---|
| title, organisation | |
| type | `internship` · `hackathon` · `research` · `fellowship` · `competition` · `job` · `scholarship` · `event` · `other` |
| link | required, http(s) |
| deadline | optional timestamptz (IST display); "rolling" if empty |
| location | `remote` · `onsite` (city) · `hybrid` |
| eligibility | free text + optional years (e.g. 2nd–3rd year) |
| stipend / prize | optional text |
| tags | chips (ML, Web, Research…) |
| description | markdown |
| postedBy, status | `active` · `expired` (computed from deadline) · `hidden` (moderated) |

## Rules
- **Anyone can post** [D-021, D-022]. Posts publish immediately. Moderators (`opportunity.moderate`: council, opportunity curator) can edit or hide them. Anyone can "report" a post as spam or expired [Proposed].
- Duplicate check on post: warn if the same link was posted in the last 60 days [Proposed].
- **Save** ⭐ an opportunity → reminders **3 days and 1 day before the deadline** in the daily digest (in-app and email) [D-021, D-023]. The default reminder schedule is [Proposed].
- **Looking for team** (hackathons): a one-tap "Find teammates" creates a linked collab post ([03-projects-collabs.md](03-projects-collabs.md)). The opportunity page shows "4 members looking for a team".
- **Track applications** [D-021]: a member marks `applied` → later `shortlisted` · `selected` · `rejected` · `withdrawn`. The applicant and `opportunity.view_applications` (council, honorable) see the details; everyone else sees aggregates. **Selected** prompts "Share the win? 🎉". If yes, an announcement-style celebration post appears and an achievement badge is awarded [D-028].
- Expired opportunities drop out of the default list but stay searchable ("Show expired").

## UX
- Default list sorted by **closing soonest**, with a "Closing this week" strip at the top. Filters: type, tags, remote, "saved", "eligible for my year".
- Cards show the deadline countdown ("closes in 3 days"), the type chip, the org, and saves/applied counts.
- Posting is a short form; paste a link first and prefill the title from the page title when possible [Proposed, a nice-to-have].

## Acceptance criteria
- A member who saved an opportunity gets a reminder in the digest 3 days and 1 day before the deadline.
- A 1st year can post an opportunity; a council member can hide it; hidden posts disappear for everyone else.
- Application details are only visible to the applicant and permitted viewers (privacy test).
