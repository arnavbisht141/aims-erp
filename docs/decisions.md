# Decision Register

Every product and technical decision, with its source. **Cite IDs in PRs and code comments** (e.g. `// D-015: core can see everyone's attendance`). To change a decision, add a new row that supersedes the old one rather than editing history.

Sources: `PO brief` = the product owner's opening brief; `R1`–`R8` = elicitation rounds with the product owner on 2026-12-28 (R8 = the handoff conversation). Full Q&A transcript: the old repo's `docs/09-requirements-elicitation.md`.

Superseded: **D-025** (1-month timeline) by **D-027**; **D-031** (Auth.js) by **D-036** (Better Auth, same intent).

| ID | Topic | Decision | Date | Source |
|---|---|---|---|---|
| D-001 | Target scale | About 200 users, single society (AIMS DTU), no multi-tenancy | 2026-12-28 | PO brief |
| D-002 | Deployment | Real production deployment with RBAC (not a demo) | 2026-12-28 | PO brief |
| D-003 | UX priority | Fun, informal, low-friction, with adoption as the primary goal | 2026-12-28 | PO brief |
| D-004 | Hierarchy is **year-based** | **4th years + alumni** = "Honorable members": most respect, **veto power**. **3rd years** = Council: working powers, most responsibility. **2nd years** = working class, mostly co-heads, **no fixed departments**. **1st years** = members with minimum access. This **reverses** the old rule in docs 02/03 that academic year ≠ role. | 2026-12-28 | R1-A1 |
| D-005 | Specific roles are composable | Any user can additionally get specific roles such as *attendance manager* or *reel manager* ("and other things like that"). This matches the existing capability system; the list must be open-ended and admin-editable. | 2026-12-28 | R1-A1 |
| D-006 | Sign-in | **Google sign-in with any email** (personal Gmail or DTU). Access is allowed only if the email is whitelisted or invited. No passwords. | 2026-12-28 | R1-B1 |
| D-007 | v1 scope | **All four groups are launch-day must-haves:** Meets & attendance; Projects; Collaborations & opportunities; Tasks, resources & polls. | 2026-12-28 | R1-C1 |
| D-008 | Fun level | **Personality + light gamification:** playful copy, illustrations, celebrations, profile badges for contributions. **No competitive leaderboards.** | 2026-12-28 | R1-D1 |
| D-009 | Veto is advisory | No veto mechanics in the app. Honorable members (4Y + alumni) get full visibility and a highlighted "honorable" status. The veto happens offline. | 2026-12-28 | R2-A7 |
| D-010 | Tier = year, auto-rollover + overrides | Tier is derived from batch / graduation year. Everyone moves up automatically each academic year, and admins can override individuals. | 2026-12-28 | R2-A8 |
| D-011 | "Co-head" is a title only | 2nd-year "co-head" is a display title with the same powers as other 2nd years. No departments, so `team_lead:<dept>` scoping is not needed for v1. | 2026-12-28 | R2-A2 |
| D-012 | Admin powers | **Tech admin** (a flag that does not depend on year) has full control. **3rd years (council)** can change member roles and grant specific roles. | 2026-12-28 | R2-A9 |
| D-013 | Attendance ingestion | Meets are **online and offline**. **Online:** the platform's attendance report is **uploaded and parsed** into the DB. **Offline:** input is **OCR of a sheet photo** or **pasted text**, processed into the DB. Manual correction must be possible after parsing. | 2026-12-28 | R3-C5 |
| D-014 | Absence levels | Absences are graded: **absent with reason** vs. **absent without reason**. Members can **submit a reason in the app**. The reason state is a **separate, visible flag** on the record. | 2026-12-28 | R3-C5 |
| D-015 | Attendance visibility | **Self + 2nd years and above** can see everyone's attendance. 1st years see only their own. (Relaxes the old "self + leads only" rule.) | 2026-12-28 | R3-D2 |
| D-016 | Projects | **Anyone can propose** (council approves). Each project has a **lead, team and open roles** people can request to join, plus **milestones and progress updates**. Finished projects get a **showcase** page (repo, demo, team). | 2026-12-28 | R3-C3 |
| D-017 | Meet types | General body meetings, workshops/sessions, **council or year-specific** meets, **project team** meets. The expected-attendee list depends on the meet type and audience. | 2026-12-28 | R3-C5 |
| D-018 | Online attendance source | **Google Meet** only. A browser extension exports **attendance PDFs**, so the first parser targets that PDF (text extraction, not OCR). **A sample PDF is needed.** | 2026-12-28 | R4-C9 |
| D-019 | Offline attendance input | The team handles OCR themselves. The app must accept **pasted text or unstructured input** (names, roll numbers, emails in any layout) and turn it into matched records. No third-party AI is required in v1. | 2026-12-28 | R4-C10 |
| D-020 | "Collaborations" = internal teammate-finding | Collaborations are **society members working together** on independent projects, assigned projects and **research**, and **finding each other** for them. It is a matchmaking feature, **not** a partner/sponsor CRM. | 2026-12-28 | R4-C2 |
| D-021 | Opportunities | **Anyone can post.** Opportunities have **deadlines with reminders**, **"looking for team" for hackathons**, and **track who applied** and the outcome. | 2026-12-28 | R4-C4 |
| D-022 | 1st-year powers | 1st years **can**: browse and join projects, **propose projects**, **post opportunities**, browse the **People directory**. Plus the baseline: vote, check attendance, update own profile and tasks. | 2026-12-28 | R5-A1 |
| D-023 | Notifications | v1: **in-app inbox + email**. No push in v1. | 2026-12-28 | R5-D4 |
| D-024 | Platform | **Browser first, very mobile-browser friendly.** A native/mobile app is a later phase. | 2026-12-28 | R5-D3 |
| D-025 | Timeline and budget | **v1 live within about 1 month (around late Jan 2027), free tiers only.** | 2026-12-28 | R5-E1/E3 |
| D-026 | Keep prototyped modules | **Tasks, Resources, Polls and Junior progress** all stay in v1, with behaviour as prototyped. Access rules will be re-mapped to the new tiers. | 2026-12-28 | R5-C6 |
| D-027 | Launch plan | **Single launch with all modules. The date moves to about 2 months (target around late Feb 2027)** instead of splitting into drops. Supersedes the 1-month part of D-025. Free tiers still apply. | 2026-12-28 | R6-E6 |
| D-028 | Badge sources | Badges come from **attendance milestones** (streak-free), **contributions** (projects shipped, resources shared, opportunities posted, helping), **achievements** (hackathon wins, internships via opportunity tracking), and **council-awarded custom shout-outs**. Still no leaderboards (D-008). | 2026-12-28 | R6-D1 |
| D-029 | Honorable powers | Honorable members (4Y + alumni) can **view everything, comment and mentor** projects. They **do not run day-to-day operations** (no council write powers by default). | 2026-12-28 | R6-A10 |
| D-030 | Directory contact info | Visible to members: **email, phone/WhatsApp (member opts in), roll number, socials and coding handles**. | 2026-12-28 | R6-B5 |
| D-031 | Auth provider | **Auth.js** with the Google provider. Sessions and accounts live in our Neon DB. Sign-in is allowed only for whitelisted emails. Replaces Clerk as the planned provider (supersedes ADR-03 assumptions in doc 08). | 2026-12-28 | R7-E7 |
| D-032 | Maintenance | The **next tech team inherits** the platform each year. Simplicity, docs and a **tech-admin handover flow** are requirements, not extras. | 2026-12-28 | R7-E2 |
| D-033 | Data migration at launch | **Member list** (bulk import, which also serves as the whitelist), **past attendance** (from Sheets), **ongoing projects and teams**. More data will be fed in later, so generic CSV import tooling is valuable. | 2026-12-28 | R7-E4 |
| D-034 | Extra launch modules | Also in v1: **announcements feed**, **events / fest planning**, **content calendar** (for reel/social managers), **minutes and documents** attached to meets. | 2026-12-28 | R7-C7/C8 |
| D-035 | Stack: one TypeScript Next.js app | Rebuild as a single Next.js (App Router) + TypeScript app with Drizzle + Neon. The FastAPI backend on branch `dev` is archived; its security and privacy ideas are ported as rules (see 09-lessons-learned). The PO delegated the choice: "choose the best one" for a solo developer who wants to learn the most relevant tech. | 2026-12-28 | R8 |
| D-036 | Auth library: Better Auth | Use **Better Auth** (Google provider, Drizzle adapter, sessions in our DB) instead of Auth.js. Auth.js is now maintained by the Better Auth team, who recommend Better Auth for new projects. The intent of D-031 is unchanged: self-hosted, Google-only, allowlist, own DB. | 2026-12-28 | R8 (delegated) |
| D-037 | Fresh brand | The rebuild does not inherit the old warm-amber look. Brand colours, fonts and illustration style are picked at build start (or from AIMS brand assets). | 2026-12-28 | R8 |
| D-038 | Solo developer, learning goal | Arnav is now the only developer. Learning the most relevant modern stack is an explicit project goal; the agent should explain its choices. | 2026-12-28 | R8 |
| D-039 | Rebuild from scratch | Start a new repo from this handoff pack. The old repo (`aims-erp`) is reference only. | 2026-12-28 | R8 |
| D-040 | Quality bar | RBAC and SSO must work smoothly. The UI must be completely professional, clean, non-slop, Gen-Z friendly, with good graphics and mobile friendly. | 2026-12-28 | R8 |
| D-041 | Keep what worked | The PO rates the existing resources (and similar library/listing) views as decent: keep their behaviour and upgrade them to production quality. (The PO also mentioned a project showcase; no projects module exists in any old branch, so build it from the spec in modules/03.) | 2026-12-28 | R8 |

---

## Product owner's own words (kept verbatim because they carry nuance)

**Hierarchy (R1):**
> 4th years and passout alumnis are honorable members with most respect and veto power, 3rd years are council members with working powers and most responsibility. 2ys are the working class, majority co-heads, no specific departments. and 1ys are purely members with minimum access. Users can also separately be given more specific roles like attendance manager or reel manager and other things like that.

**Admin powers (R2):**
> tech admin has utmost control and 3ys can change member roles etc

**Attendance (R3):**
> A mix, meets happen both online and offline, online meets produce an attendance report which can directly be uploaded and churned into the db, while offline meets might require OCR or get text based attendance as input which needs to be processed into the db. Different levels of absentees exist, with or without given reason, we might integrate the reason giving feature in the website, and make it a separate flag thats also visible.

**Online meets (R4):**
> Google Meet, we use google meets and an extension that produces attendance pdfs

**Offline input (R4):**
> we'll handle the ocr ourselves, make the application ready for text input or unstructured input aswell, for the attendance

**Collaborations (R4):**
> collaborations for the scope of this application means fellow society mates working together on things like independant projects, assigned ones and even research, finding each other for the same

**Platform (R5):**
> mobile app is a later stage of development, first we work on browser, but need it to be very mobile browser friendly though

**Rebuild brief (R8):**
> The components like the project showcase, resources and opportunities work decent right now, although of course they need a production level upgrade. Mainly need to make sure that the RBAC and SSO work smoothly, and the new website needs to look completely professional, clean, non slop, and genz friendly with good graphics and mobile friendly nature.

> Keep in mind im the only one working on this project now, keep the best design choices you think, this project is also aimed at making me learn and have the best experience in the most relevant technologies, so choose the best one from that perspective.
