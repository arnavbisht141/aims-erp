# 03. Roles, Permissions and Privacy (RBAC)

This is the most important spec in the pack. The old codebase changed its role model three times (`junior/member/senior/admin` → `+attendance_manager` → `member/co_head/upper_council/admin/alumni` + capabilities). It kept deprecated aliases and adapters that silently dropped permissions. **Implement the model below once, centrally, with tests, before building features.**

---

## 1. The model in one picture

```
Viewer permissions = TIER_GRANTS[tier]
                   ∪ permissions of every active specific role they hold
                   ∪ (isTechAdmin ? ALL_PERMISSIONS : ∅)

tier = tierOverride (if set and not expired)
       ?? deriveTierFromGradYear(gradYear, today, rolloverDate)
       ?? "member"
```

Then **object-level policies** decide things that depend on the specific record (is this my project? am I the assignee?).

## 2. Tiers [Confirmed D-004, D-009, D-010, D-011, D-029]

| Tier (`Tier`) | Who | UI label | Character |
|---|---|---|---|
| `member` | 1st years | "1st year" | Minimum access: take part, learn, propose, post opportunities [D-022] |
| `core` | 2nd years | "Co-head" (title only [D-011]) | The working class: do the work, see attendance [D-015], help 1st years learn |
| `council` | 3rd years | "Council" | Working powers and most responsibility: run operations, grant specific roles [D-012] |
| `honorable` | 4th years + alumni | "Honorable" | Most respect. **View everything, comment, mentor**, no day-to-day operations [D-029]. The "veto" is advisory and exercised offline [D-009]. Distinct visual treatment (e.g. a special ring/badge). |

**Tech admin** is a boolean flag (`isTechAdmin`), not a tier. It grants every permission [D-012] and does not depend on year. Typically 1–2 people, handed over yearly [D-032].

### 2.1 Deriving the tier from the year [Confirmed D-010; dates Open A11]
Store `gradYear` (the year the degree ends, e.g. 2029). Never store the tier itself, except as an override.

```ts
// Academic year runs from ROLLOVER (default 1 Aug, Asia/Kolkata) to the day before the next one.
// E = the calendar year in which the *current* academic year ends.
//   e.g. on 2026-12-28, academic year Aug 2026–Jul 2027 → E = 2027
// yearOfStudy = 4 - (gradYear - E)
//   gradYear 2027 → 4th year, 2028 → 3rd, 2029 → 2nd, 2030 → 1st
//   gradYear < E → graduated (alumni)

function deriveTier(gradYear: number, now: Date, rollover = { month: 8, day: 1 }): Tier {
  const E = academicYearEnd(now, rollover);          // compute in Asia/Kolkata
  if (gradYear < E) return "honorable";              // alumni
  const year = 4 - (gradYear - E);
  if (year >= 4) return "honorable";
  if (year === 3) return "council";
  if (year === 2) return "core";
  return "member";                                   // year 1, or not started yet (year <= 0)
}
```

- **The rollover happens automatically** because the tier is computed from today's date. No cron job flips tiers.
- **Overrides:** `tierOverride`, `tierOverrideReason` and `tierOverrideUntil` on the member. They cover lateral entries, M.Tech students, someone who took a year off, or a 2nd year acting as council. Only the tech admin can set overrides [Proposed].
- **Membership status** is separate: `active | alumni | inactive`. `inactive` cannot sign in. When `gradYear < E`, set status `alumni` automatically (computed, or a daily cron that also notifies them).
- **Programs other than a 4-year B.Tech** (M.Tech, MBA, 5-year dual degree) are [Open A12]. The default rule is to use `gradYear` and let the tech admin override.
- The **academic-year boundary is a setting** (default 1 August). It is [Open A11] whether the council wants a manual "confirm rollover" step. Default: automatic, plus a notification to council and tech admin the week before.

## 3. Specific roles [Confirmed D-005, D-012]

"Users can also separately be given more specific roles like attendance manager or reel manager and other things like that."

- **Permissions are code constants** (§4), because code checks them.
- **Specific roles are data**: an admin-editable `role_definitions` table, each row a named bundle of permissions (label, description, colour/icon). Council can create new ones without a deploy (subject to §7).
- **Grants** (`member_roles`): member, role, optional `scope` (e.g. a project or event ID; not needed in v1 since there are no departments [D-011]), `grantedBy`, `grantedAt`, `expiresAt` (nullable), `revokedAt`.
- **Default expiry** [Open B4, default Proposed]: a new grant expires at the next rollover date unless the granter picks "permanent" or another date. Expired and revoked grants stay in the table for history.

Starter role definitions [Proposed] (seed them; council can edit):

| Key | Label | Permissions |
|---|---|---|
| `attendance_manager` | Attendance manager | `meet.create`, `meet.manage_any`, `attendance.record`, `attendance.view_all`, `attendance.excuse_review`, `attendance.excuse_view_reason` |
| `reel_manager` | Reel manager | `content.manage` |
| `event_organizer` | Event organizer | `event.manage`, `meet.create`, `task.create` |
| `resource_curator` | Resource curator | `resource.review`, `resource.assign`, `resource.manage_categories` |
| `opportunity_curator` | Opportunity curator | `opportunity.moderate` |
| `poll_manager` | Poll manager | `poll.create`, `poll.manage_any` |
| `announcer` | Announcer | `announcement.post` |
| `minutes_keeper` | Minutes keeper | `minutes.write` |

## 4. Permission catalogue and tier grants [Proposed, derived from Confirmed decisions]

✅ = granted by tier. `R` = only via a specific role. **Tech admin has everything.** "own" = object-level policy (§6) also applies.

| Permission | Meaning | member (1Y) | core (2Y) | council (3Y) | honorable |
|---|---|:-:|:-:|:-:|:-:|
| **People** | | | | | |
| `people.view` | Directory and profiles, incl. email, roll no., phone if opted in [D-030] | ✅ | ✅ | ✅ | ✅ |
| `profile.edit_own` | Edit own profile | ✅ | ✅ | ✅ | ✅ |
| **Meets and attendance** | | | | | |
| `meet.view` | See meets (subject to audience rule §5.2) | ✅ | ✅ | ✅ | ✅ |
| `meet.create` | Create meets | R | R | ✅ | — |
| `meet.manage_any` | Edit/cancel any meet | R | R | ✅ | — |
| `attendance.view_own` | Own attendance history and stats | ✅ | ✅ | ✅ | ✅ |
| `attendance.view_all` | Everyone's attendance [D-015] | R | ✅ | ✅ | ✅ |
| `attendance.record` | Import, mark, edit attendance | R | R | ✅ | — |
| `attendance.excuse_submit` | Submit a reason for own absence [D-014] | ✅ own | ✅ own | ✅ own | ✅ own |
| `attendance.excuse_review` | Accept/reject reasons | R | R | ✅ | — |
| `attendance.excuse_view_reason` | Read the *text* of others' reasons (§5.3) | R | — | ✅ | ✅ |
| `minutes.write` | Write minutes/docs on a meet | R | R | ✅ | — |
| **Projects and collabs** | | | | | |
| `project.view` | Approved projects | ✅ | ✅ | ✅ | ✅ |
| `project.propose` | Propose a project [D-022] | ✅ | ✅ | ✅ | ✅ |
| `project.view_proposals` | See all pending proposals | — | ✅ | ✅ | ✅ |
| `project.approve` | Approve/reject proposals [D-016] | — | — | ✅ | — |
| `project.create_assigned` | Create an assigned project with a team directly | — | — | ✅ | — |
| `project.manage_any` | Edit/archive any project | — | — | ✅ | — |
| `project.mentor` | Join a project as mentor [D-029] | — | — | ✅ | ✅ |
| `project.request_join` | Request to join an open role | ✅ | ✅ | ✅ | ✅ |
| `collab.post` | Post on the collab board [D-020] | ✅ | ✅ | ✅ | ✅ |
| `showcase.publish_public` | Make a showcase page public outside the app [Open C16] | — | — | ✅ | — |
| **Opportunities** | | | | | |
| `opportunity.post` | Post an opportunity [D-021, D-022] | ✅ | ✅ | ✅ | ✅ |
| `opportunity.moderate` | Edit/hide anyone's post | R | R | ✅ | — |
| `opportunity.view_applications` | See who applied, with outcomes | — | — | ✅ | ✅ |
| **Resources and learning** | | | | | |
| `resource.suggest` | Suggest a resource (goes to review) | ✅ | ✅ | ✅ | ✅ |
| `resource.review` | Publish/decline suggestions; own posts auto-publish | R | R | ✅ | — |
| `resource.assign` | Assign resources to people/groups | R | ✅ | ✅ | — |
| `resource.manage_categories` | Edit topic list | R | — | ✅ | — |
| `learning.view_all` | See 1st years' learning progress | — | ✅ | ✅ | ✅ |
| `learning.manage` | Add learning items, update others' items | — | ✅ | ✅ | — |
| **Tasks** | | | | | |
| `task.create` | Create and assign tasks [Open C17: confirm core] | — | ✅ | ✅ | — |
| `task.view_all` | See every task | — | — | ✅ | ✅ |
| `task.manage_any` | Edit/close any task | — | — | ✅ | — |
| **Polls** | | | | | |
| `poll.vote` | Vote | ✅ | ✅ | ✅ | ✅ |
| `poll.create` | Create polls | R | R | ✅ | — |
| `poll.manage_any` | Close any poll, see live results | R | R | ✅ | — |
| `poll.view_live_results` | Live counts regardless of visibility rule | — | — | ✅ | ✅ |
| **Announcements, events, content** | | | | | |
| `announcement.post` | Post, pin, edit announcements | R | R | ✅ | — |
| `event.view` | See events | ✅ | ✅ | ✅ | ✅ |
| `event.manage` | Create/edit events, manage volunteers | R | R | ✅ | — |
| `event.volunteer` | Sign up for volunteer slots | ✅ | ✅ | ✅ | ✅ |
| `content.view` | See the content calendar [Proposed: all] | ✅ | ✅ | ✅ | ✅ |
| `content.manage` | Create/edit/move content items | R | R | ✅ | — |
| **Comments** | | | | | |
| `comment.post` | Comment on things you can see | ✅ | ✅ | ✅ | ✅ |
| `comment.moderate` | Delete anyone's comment | — | — | ✅ | — |
| **Badges** | | | | | |
| `badge.award` | Award a custom/manual badge [D-028] | — | — | ✅ | — |
| `badge.manage_catalog` | Create/edit badge definitions | — | — | ✅ | — |
| **Administration** | | | | | |
| `roles.grant` | Grant/revoke specific roles [D-012] | — | — | ✅ | — |
| `roles.define` | Create/edit role definitions (bounded by §7) | — | — | ✅ | — |
| `audit.view` | Read the audit log | — | — | ✅ | — |
| `members.manage` | Allowlist add/import, deactivate, edit grad year | — | — | — | — |
| `tier.override` | Set tier overrides | — | — | — | — |
| `techadmin.manage` | Grant/transfer tech admin | — | — | — | — |
| `settings.manage` | Rollover date, thresholds, meet types, categories | — | — | — | — |
| `data.import` | Bulk imports (members, past attendance, projects) [D-033] | — | — | — | — |

The last five rows are **tech admin only** (via `ALL_PERMISSIONS`).

## 5. Privacy and visibility rules
Enforce these in the **data access layer**. Data a viewer may not see is never queried into a response, serialised into props, or sent to the browser.

### 5.1 People [Confirmed D-030]
- Every signed-in member sees: name, photo, pronouns (optional), year/tier/title, bio, skills, interests, coding and social handles, **email**, **roll number**, and **phone/WhatsApp only if the person opted in** (`phoneVisible`).
- Profiles and the directory **never** show attendance percentages, learning progress, excuse reasons, or poll choices.
- Badges and projects **are** shown on profiles (that's the fun part).
- A public showcase page (if ever enabled) shows name, photo and role on the project only. Never email, roll number or phone.

> Note: the FastAPI branch hid emails from non-leads. The product owner's later decision D-030 makes emails visible to all members. D-030 wins.

### 5.2 Meets [Proposed]
- Meets whose audience includes the viewer are visible to them, and so are all GBMs and workshops.
- Council-only and year-specific meets are visible to their audience, plus council, honorable, and anyone with `attendance.view_all`.
- Project-team meets are visible to the team, council and honorable.
- **Headcount** ("38 showed up") of a past meet is visible to anyone who can see the meet. Who-was-there is governed by §5.3.

### 5.3 Attendance [Confirmed D-014, D-015; reason text Proposed]
| Data | Self | 1st years (others') | `attendance.view_all` (core, council, honorable, attendance manager) |
|---|:-:|:-:|:-:|
| Own records, stats | ✅ | — | ✅ |
| Others' present/absent | — | ❌ | ✅ |
| Excuse **flag** (absent with / without reason, pending/accepted/rejected) [D-014: "a separate flag that's also visible"] | ✅ | ❌ | ✅ |
| Excuse **reason text** (may be medical or personal) | ✅ | ❌ | only with `attendance.excuse_view_reason` (council, honorable, attendance manager) |

### 5.4 Learning progress [Proposed, based on D-026]
- Visible to the person themself and to anyone with `learning.view_all` (core and up).
- Never on profiles or in the directory.

### 5.5 Polls [Proposed; ported from the FastAPI branch]
- Results visibility per poll: `always`, `after_vote` or `after_close`. Closed polls show results to all.
- Viewers with `poll.view_live_results` or `poll.manage_any`, and the poll's creator, see live counts at all times.
- **Individual ballots are never exposed.** Clients only receive counts, plus the viewer's own choice. If a list of votes is ever needed, pseudonymise voter IDs with an HMAC keyed by a server secret (`voter-<hash>`), as the FastAPI branch did.
- Participation count ("31 of 180 voted") is visible to managers.

### 5.6 Projects, collabs, opportunities
- Proposed (not yet approved) projects: proposer, `project.view_proposals` holders, tech admin.
- Approved, active and completed projects: everyone.
- Join requests: the requester, project leads, council.
- Opportunity **applications** (who applied, outcomes): the applicant, plus `opportunity.view_applications`. Everyone else sees aggregates only ("7 members applied, 2 selected 🎉"). A member can choose to make their own outcome public, e.g. by sharing a "selected" celebration [Proposed].

### 5.7 Tasks [from prototype]
- Visible to the assignee, the creator, and holders of `task.view_all`.
- Comments inherit the visibility of what they're attached to.

### 5.8 Resources [from prototype]
- Published resources: everyone.
- Pending suggestions: the submitter and holders of `resource.review`.
- Individual assignment status: the assignee and holders of `learning.view_all`.

### 5.9 Admin data
- The audit log requires `audit.view`. The allowlist and import history require `members.manage`.

## 6. Object-level policies [Proposed]
Pure functions in `src/server/authz/policies.ts`, each taking `(viewer, record, context)`.

| Policy | Allowed when |
|---|---|
| `canEditProfile(v, member)` | `v.memberId === member.id` or tech admin |
| `canManageProject(v, project)` | v is a lead of the project, or `project.manage_any` |
| `canDecideJoinRequest(v, project)` | `canManageProject` |
| `canPostProjectUpdate(v, project)` | v is on the team (lead, member, mentor) or `project.manage_any` |
| `canEditTask(v, task)` | creator, or `task.manage_any` |
| `canUpdateTaskStatus(v, task)` | assignee, or `canEditTask` |
| `canClosePoll(v, poll)` | creator, or `poll.manage_any` |
| `canVote(v, poll)` | `poll.vote` and poll open and v in poll audience and v hasn't voted (votes are final [carried over]) |
| `canEditOpportunity(v, opp)` | poster, or `opportunity.moderate` |
| `canEditCollabPost(v, post)` | author, or `project.manage_any` |
| `canEditResource(v, r)` | submitter while pending, or `resource.review` |
| `canSubmitExcuse(v, record)` | own record, status absent, within the excuse window (default: until 7 days after the meet [Open C11]) |
| `canEditMeet(v, meet)` | creator, or `meet.manage_any` |
| `canWriteMinutes(v, meet)` | `minutes.write`, or meet creator |
| `canEditContentItem(v, item)` | owner, or `content.manage` |
| `canDeleteComment(v, c)` | author, or `comment.moderate` |

## 7. Escalation and safety invariants (must be tested)
1. **No escalation through roles:** a non-tech-admin can only create or edit a role definition whose permissions **they themselves hold**, and only grant roles whose permissions they hold.
2. The **admin-only permissions** (`members.manage`, `tier.override`, `techadmin.manage`, `settings.manage`, `data.import`) can never be placed in a role definition except by a tech admin.
3. Council cannot grant or revoke tech admin and cannot set tier overrides.
4. **At least one active tech admin must always exist.** You can't remove your own flag if you're the last one.
5. Every change to tier override, tech admin, role definitions, role grants, attendance records and member status writes an **audit log** entry (actor, action, target, before, after, timestamp).
6. Deactivating a member deletes their auth sessions immediately.
7. The client never sends `tier`, `role`, `isTechAdmin` or `memberId`-as-actor. The actor always comes from the session.

## 8. Enforcement architecture
```
src/server/
  auth/          better-auth config, getSession()
  authz/
    permissions.ts   PERMISSIONS const, Permission type, TIER_GRANTS, ADMIN_ONLY
    tier.ts          academicYearEnd(), deriveTier(), resolveTier(member, now, settings)
    viewer.ts        getViewer() (React cache(): one DB round-trip per request), requireViewer(), can(), assertCan()
    policies.ts      object-level policies (§6)
  data/          one module per domain; every exported fn takes viewer; applies §5
  actions/       server actions built with action(schema, handler)
```

Sketch [Proposed]:
```ts
export type Viewer = {
  userId: string; memberId: string; name: string;
  tier: Tier; yearOfStudy: number | null; isTechAdmin: boolean;
  permissions: ReadonlySet<Permission>; roleKeys: string[];
};

export function can(v: Viewer, p: Permission) { return v.isTechAdmin || v.permissions.has(p); }
export function assertCan(v: Viewer, p: Permission) {
  if (!can(v, p)) throw new ForbiddenError(p);   // mapped to a friendly UI message
}
```

- The UI uses the same `can()` (passed down from the server as a plain list of permission keys) **only to decide what to show**. The server re-checks everything.
- The Next.js proxy/middleware does an **optimistic** redirect to `/sign-in` when there is no session cookie. It is **not** a security boundary; the DAL is.
- Pages that need a permission call `assertCan` in the server component and render a friendly "not for you (yet)" state, not a crash.

## 9. Required tests
1. **Tier derivation:** boundaries around the rollover date (31 Jul vs 1 Aug in IST), alumni, not-yet-started, overrides with expiry.
2. **Permission matrix:** a table-driven test asserting this document's §4 table exactly, for every tier, every starter role and tech admin. If the table changes, the test changes in the same PR.
3. **Privacy tests per DAL function** (port the style of `reference/fastapi-dev-branch/test_privacy.py`). For each tier, assert what comes back, e.g. a 1st year's `listAttendanceForMeet` contains only their own row, and reason text is absent for a core viewer.
4. **Escalation tests** for §7.
5. **Action guard coverage:** a test that imports every server action module and fails if an exported action isn't built with the `action()` wrapper (or a lint rule to the same effect).
6. **E2E (Playwright):** a non-allowlisted Google account is rejected; a 1st year can't open `/admin/*`; a 1st year can't call a council action directly (POST without UI).
