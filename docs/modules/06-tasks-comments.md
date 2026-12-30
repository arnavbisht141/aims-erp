# Module: Tasks and comments

Kept from the prototype [D-026] as lightweight coordination: "who's doing what by when", not a full project-management tool.

## Tasks
| Field | Notes |
|---|---|
| title (required), description | |
| assignee | one member (required) [prototype]. Multi-assignee [Open, post-launch] |
| createdBy | |
| status | `todo` · `in_progress` · `done` |
| dueDate | optional |
| context link | optional: project, meet, event, content item, poll, resource |
| createdAt, updatedAt, completedAt | |

### Rules [prototype, re-mapped]
- **Create:** `task.create` (core and council [Open C17 for core], plus anyone with a role that bundles it, e.g. event organizer). Project leads can create tasks *within their project* for team members [Proposed].
- **See:** assignee, creator, `task.view_all` (council, honorable).
- **Update status:** assignee, creator, `task.manage_any`.
- **Edit/delete:** creator, `task.manage_any`.
- Assigning notifies the assignee (in-app + email). Overdue tasks show up in the daily digest.

### UX to keep
- Tabs: **Assigned to me** · **Created by me** · **All** (if permitted). Plus a status filter.
- Sort: in progress → to do → done; then by due date (no date last); then newest [from `lib-selectors.ts` `compareTasks`].
- A detail sheet (bottom sheet on mobile) with description, a status control and comments.
- An open-task count badge on the nav item.
- Toasts: "Task created and assigned to Riya." / "Task marked as done." Celebrate completion with a small, tasteful animation.

## Comments
- Attach to: resource, task, poll, project, project update, opportunity, meet, announcement [Proposed list].
- **Visibility = visibility of the parent.** Never return comments on things the viewer can't see.
- Author, text (plain text with auto-linked URLs; markdown-lite [Proposed]), createdAt, editedAt.
- Empty or whitespace-only comments are rejected (client and server).
- Authors can edit (shown as "edited") and delete their own. `comment.moderate` (council) can delete any; deletion is audited.
- @mentions that notify the mentioned member [Proposed, cheap and adoption-positive].
- No real-time updates needed; refresh on action.
