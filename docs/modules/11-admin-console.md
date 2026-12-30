# Module: Admin console

Entry at `/admin`, shown to anyone holding any admin-ish permission. Each section checks its own permission.

## Sections
| Section | Permission | What it does |
|---|---|---|
| **Members & allowlist** | `members.manage` (tech admin) | Add one member (name, emails, grad year, roll no., phone, title); **CSV import** with preview, validation and a dry run [D-033]; deactivate/reactivate (kills sessions); edit grad year; manage alternate emails; see last sign-in |
| **Access requests** | `members.manage` | Approve/decline people who signed in but weren't on the list (see [04-auth-sso.md §3](../04-auth-sso.md)) |
| **Tier overrides** | `tier.override` (tech admin) | Set/clear override with reason and expiry |
| **Roles** | `roles.grant`, `roles.define` (council) | See role definitions; create/edit within the escalation rules (03 §7); grant/revoke to members with expiry (default: next rollover); see who holds what |
| **Tech admins** | `techadmin.manage` | Grant/transfer; at least one must remain |
| **Imports** | `data.import` (tech admin) | Past attendance, projects, members; each import keeps its raw file/text, a result summary and who ran it |
| **Audit log** | `audit.view` (council) | Filterable log: actor, action, target, before/after diff, time |
| **Settings** | `settings.manage` (tech admin) | Rollover date, attendance threshold defaults, excuse window, meet types, resource topics, roll-number regex, email on/off globally |
| **Society health** | council | Weekly active members, meets this month, avg attendance, projects active/completed, opportunities posted, application outcomes. Adoption is the success metric, so show it [Proposed] |
| **Handover** | tech admin | The checklist from 04 §6, with tick-boxes and notes |

## CSV import rules (members) [Proposed]
- Columns: `name, email, alt_emails (semicolon-separated), grad_year, roll_no, phone, title`.
- Validate every row; show errors per row; nothing is written until the whole file is valid or the admin chooses "import valid rows only".
- Upsert by email: existing members are updated (diff shown) and never duplicated.
- Each import writes an audit entry with counts.

## Acceptance criteria
- A council member can grant "Attendance manager" to a 2nd year until 31 July; that 2nd year can import attendance immediately, and loses the ability after expiry.
- A council member cannot create a role containing `members.manage` (escalation test).
- Deactivating a member signs them out everywhere within one request.
