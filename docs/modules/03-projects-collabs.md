# Module: Projects and the collab board

**Why members open it:** to find something real to build, to find teammates, and to show off what they shipped. For adoption this is the most "fun" module, so it deserves the best design.

> The old codebase had **no projects module at all**. Build this fresh from the spec below.

## 1. Projects [Confirmed D-016, D-020, D-022, D-029]

### Lifecycle
```
            propose (anyone)                  approve (council)
  [draft] ─────────────────▶ [proposed] ───────────────────────▶ [active] ──▶ [completed] ──▶ showcase
                                │ reject (with reason)              │
                                ▼                                   └──▶ [paused] / [archived]
                           [rejected]
  assigned projects: council creates directly as [active] with a team [Proposed]
```

### Fields
| Field | Notes |
|---|---|
| title, tagline (one line), description (markdown) | |
| kind | `independent` · `assigned` · `research` [D-020] |
| status | as above |
| tags / tech stack | chips; used for matching |
| links | repo, demo, paper, design, docs (typed links) |
| cover image | optional; generated fallback (see design system) |
| leads | 1–2 members (the proposer by default) |
| team | `project_members` with role: `lead` · `member` · `mentor` |
| open roles | title ("Frontend dev"), skills wanted, slots, status `open`/`filled` |
| milestones | title, due date, done |
| updates | short posts (text + links) by the team; feed on the project page |
| startedAt, completedAt | |

### Rules
- **Anyone can propose** [D-022]. A proposal notifies the council. The council approves or rejects with a reason; the proposer is notified.
- **Join flow:** a member taps "Request to join" on an open role, adding an optional message ("I've done 2 FastAPI projects"). The leads get a notification and accept or decline. On accept, the member joins with that role, and the role's slot count decreases (auto-`filled` at 0).
- **Mentors:** honorable members (and council) can join as `mentor` without filling a slot [D-029].
- **Updates and milestones** keep projects alive. Show "last updated 3 weeks ago" gently on stale projects, and nudge leads [Proposed].
- **Completion:** leads mark the project completed and fill in the showcase fields (summary, outcome, links, cover). This awards the "Shipped it" badge to the team [D-028].
- Leaving a project: members can leave; leads must hand over lead before leaving.

### Showcase [Confirmed D-016]
- A gallery of completed projects (the society's portfolio). Cards show cover, title, tagline, team avatars and tech chips.
- Showcase pages never show emails, roll numbers or phones.
- Whether showcase pages can be **public on the internet** (for recruiting and sponsors) is [Open C16]. Default: internal only, with a per-project "public" toggle that requires `showcase.publish_public` (council). If enabled, public pages are static and contain no personal contact data.

## 2. Collab board [Confirmed D-020]
"Collaborations" = **society members finding each other** to work together on independent projects, assigned projects and research. It is not an external partner CRM.

### Collab post
| Field | Notes |
|---|---|
| kind | `teammates_for_project` · `research_partner` · `hackathon_team` · `study_buddy` · `other` |
| title, body | "Looking for a frontend person for a RAG side-project" |
| skills wanted | chips |
| commitment | e.g. "~5 hrs/week", "weekend hackathon" |
| linked project / opportunity | optional (hackathon team-ups link to an opportunity [D-021]) |
| status | `open` · `closed`; auto-expires after 30 days unless renewed [Proposed] |

### Rules and UX
- Anyone can post [Proposed, consistent with D-022].
- **"I'm interested"** button with an optional note → notifies the author, who sees the list of interested people with their profiles and contacts them (WhatsApp/email links). No chat in the app [non-goal].
- **Matching without AI** [Proposed]: "People who might fit" on a post = active members with `openToCollab = true` whose skills overlap the wanted skills, ranked by overlap count. On Home, show "Posts that match your skills".
- Converting a post into a project proposal is one tap, prefilling the fields.

## 3. Permissions
`project.*`, `collab.post`, `showcase.publish_public`; object policies `canManageProject`, `canDecideJoinRequest`, `canPostProjectUpdate`, `canEditCollabPost`. See [03-rbac.md](../03-rbac.md).

## 4. Migration [D-033]
Tech admin CSV/JSON import of ongoing projects: title, kind, status, leads (emails), members (emails + role), links.

## 5. Acceptance criteria
- A 1st year can propose a project from a phone in under 2 minutes; the council sees it in their queue.
- Request-to-join → accept updates the team, the slot count and both parties' notifications.
- Completing a project awards badges to every team member and shows it in the showcase gallery.
- Collab "people who might fit" only lists members who opted in to collaborate.
