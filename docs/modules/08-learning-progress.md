# Module: Learning progress (1st years)

Replaces the "junior tracking" Google Sheet [D-026]. It helps 2nd years and council support 1st years without exposing anyone publicly.

## Model [from prototype]
A person's learning list = **assigned resources** (from the Resources module) + **standalone learning items** (e.g. "Finish Andrew Ng week 3", with an optional due date).

| Learning item field | Notes |
|---|---|
| memberId | the learner (normally a 1st year, but anyone can have items) |
| kind | `resource` (links to a resource assignment) · `item` |
| title, dueDate | |
| status | `not_started` · `in_progress` · `completed` |
| assignedBy, createdAt, updatedAt | |

**Never conflate** a resource's publication status with a person's progress on it [prototype rule].

## Rules
- The learner updates their own status.
- `learning.manage` (core, council) can add items and update anyone's.
- **Visibility:** the learner and `learning.view_all` (core, council, honorable). Never on profiles or in the directory [03-rbac.md §5.4](../03-rbac.md).
- Completion % = completed ÷ total, rounded; 0 when nothing is assigned [from `lib-selectors.ts` `countProgress`].

## UX
- **Learner:** "My learning" on Home and the profile (private section): a checklist with progress ring and due dates. Celebrate on completing everything assigned.
- **Core/council:** a "1st-year progress" view listing each 1st year with completion %, items, last activity, a search box and a sort ("needs a nudge" = lowest % or stale). A detail sheet lets them add items and update statuses.
- Make it supportive, not surveillance: copy like "Arjun might need a hand" instead of red "behind" labels.

## Acceptance criteria
- A 1st year can never fetch another person's learning items (privacy test).
- A core member can add an item to a 1st year, and the 1st year sees it immediately.
