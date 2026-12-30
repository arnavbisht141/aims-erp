# 02. Glossary

Use these words consistently in code (identifiers), UI copy and docs.

| Term | Code name | Meaning |
|---|---|---|
| **AIMS** | — | AI & ML Society, Delhi Technological University (DTU). The only organisation using the app. |
| **Member** (person) | `member` | Anyone on the society roster, whatever their tier. A *member* has a `members` row; their login identity is a separate Better Auth `user` row linked to it. |
| **Member** (tier) | `tier = "member"` | The 1st-year tier. In UI copy, say "1st year" to avoid confusion with "member" as a person. |
| **Tier** | `Tier` | Structural level derived from academic year: `member` (1Y), `core` (2Y), `council` (3Y), `honorable` (4Y + alumni). See [03-rbac.md](03-rbac.md). |
| **Co-head** | display title | What 2nd years are called. Title only, same powers as tier `core` [D-011]. |
| **Council** | `tier = "council"` | 3rd years. The working leadership. |
| **Honorable member** | `tier = "honorable"` | 4th years and graduated alumni. Highest respect, advisory "veto" exercised offline [D-009]. |
| **Alumni** | `membershipStatus = "alumni"` | Graduated members. Tier `honorable`. |
| **Tech admin** | `isTechAdmin` | A flag (not a tier) giving full platform control. Independent of year. |
| **Specific role** | `RoleDefinition` / `MemberRole` | An admin-editable bundle of permissions granted to a person, optionally time-bound (e.g. "Attendance manager", "Reel manager"). Called *capability* in the old code. |
| **Permission** | `Permission` | A code-defined key such as `attendance.import`. Tiers and specific roles grant permissions. |
| **Viewer** | `Viewer` | The signed-in person making the current request, with their resolved tier and permissions. |
| **Grad year** | `gradYear` | Calendar year the person's degree ends (e.g. 2029). The tier is computed from it. |
| **Academic year** | — | 1 August to 31 July [Open A11: default rollover date]. Year of study rolls over automatically. |
| **Allowlist** | `members.email` + `member_emails` | Emails allowed to sign in. Adding someone to the roster = allowlisting them. |
| **Meet** | `meet` | Any meeting with attendance: GBM, workshop, council/year meet, project-team meet. (The old code said "session"; avoid, it clashes with auth sessions.) |
| **GBM** | `meet.type = "gbm"` | General body meeting, whole society. |
| **Audience** | `meet.audience` | Who is *expected* at a meet (all, certain tiers or years, a project team). Defines who counts as absent. |
| **Attendance import** | `attendance_import` | One upload or paste of raw attendance (Meet PDF, text) plus its parse/match results, reviewed before commit. |
| **Excuse** | `excuseStatus` | A member's reason for missing a meet: `none`, `pending`, `accepted`, `rejected` [D-014]. |
| **Project** | `project` | Something members build or research together. Kinds: `independent`, `assigned`, `research`. |
| **Open role** | `project_role` | A slot on a project ("Frontend dev", "needs 2") that people can request to join. |
| **Collab post** | `collab_post` | A "looking for teammates / partner" post on the collab board, optionally linked to a project or opportunity [D-020]. |
| **Showcase** | `project.showcase` | Presentation page for a finished project (summary, cover, repo/demo links, team). |
| **Opportunity** | `opportunity` | Internship, hackathon, research role, competition and the like, posted by any member [D-021]. |
| **Application** | `opportunity_application` | A member's own record that they applied, and the outcome. |
| **Resource** | `resource` | A learning link (course, paper, video, docs…) in the library. |
| **Learning item** | `learning_item` | Something a 1st year is working through: an assigned resource or a standalone item. |
| **Badge** | `badge` | A profile award: automatic (attendance milestone, contribution, achievement) or council-awarded [D-028]. |
| **Content item** | `content_item` | A planned social-media post or reel in the content calendar. |
| **Audit log** | `audit_log` | Append-only record of sensitive actions (role changes, attendance edits, imports). |
