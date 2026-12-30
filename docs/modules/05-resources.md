# Module: Resources library

**Status in the old app:** one of the parts that "works decently" (product owner, 2026-12-28). Keep the behaviour, rebuild on the server, and upgrade the polish [D-026].

## Fields [from prototype]
| Field | Notes |
|---|---|
| title, description | |
| url | http(s), validated |
| type | `blog` · `paper` · `video` · `course` · `documentation` · `tool` · `other`. (`opportunity`/`competition` moved to the Opportunities module.) |
| topic (category) | from an editable list; seed: Machine Learning, Deep Learning, Python, Web Development, Competitive Programming, Research, Data Science, MLOps |
| note | "Why it is useful" (optional, from the submitter) |
| reviewStatus | `published` · `pending_review` · `declined` (keep declined rows with a reason instead of deleting [Proposed]) |
| submittedBy, createdAt | |

## Rules [from prototype, re-mapped to new tiers]
- **Anyone can suggest** a resource → `pending_review` → reviewers (`resource.review`: council, resource curator) **publish** or **decline** (with an optional reason shown to the submitter).
- Reviewers' own submissions publish immediately.
- Pending suggestions are visible only to the submitter and reviewers.
- **Assign** (`resource.assign`: core and up, curators): pick people or a group ("all 1st years", "all core", custom). This creates learning items; duplicates are skipped silently, with "Already assigned" shown in the picker.
- An assignee sets their status `not_started` → `in_progress` → `completed`. Assignment status is visible to the assignee and `learning.view_all` holders only.
- Comments on resources (see [06-tasks-comments.md](06-tasks-comments.md)).
- Bookmark ("save to my list") [Proposed, low cost].

## UX to keep (it worked)
- Search over title, description and topic; type filter; topic filter; an **"Assigned to me"** toggle. Filters combine. There's a "Clear filters" action and a live result count ("12 resources match your filters").
- A reviewer banner: "3 suggestions waiting for review" → toggles to the pending view.
- Resource cards: title, description, type, topic, submitter, date added, and the viewer's assignment status when assigned.
- Detail page: external link (`target="_blank" rel="noreferrer"`), contributor, date, the viewer's status control, assignment panel (for assigners), comments.
- Friendly empty states: "Nothing assigned to you yet. When a lead assigns you something to work through, it will show up here."
- Toast copy, e.g.: "Thanks! Your suggestion is in, pending review." / "Published. Everyone in AIMS can now see this resource."

## Upgrade for production
- Rich link previews (favicon, site name; fetch the title on submit, server-side with a timeout).
- Duplicate-URL warning on suggest.
- "Learning paths" (an ordered list of resources) [Open, nice-to-have post-launch].

## Acceptance criteria
- A suggestion is invisible to other members until published.
- Assigning to "all 1st years" creates one learning item per active 1st year, with no duplicates on repeat.
- Status updates show up immediately in the assignee's learning view and in the core/council progress view.
