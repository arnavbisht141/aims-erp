# 11. Open Questions

Each question has a **default** so the build isn't blocked. Ask the product owner and update [decisions.md](decisions.md) when answered.

The defaults below are what the app currently does; [12-build-status.md](12-build-status.md) lists exactly how each one was built.

| ID | Question | Default used until answered | Needed by |
|---|---|---|---|
| **D7** | **Sample attendance inputs:** (a) a PDF from the Google Meet attendance extension, (b) a real pasted offline list, (c) the DTU roll-number format(s). | Free-text parser first; PDF parser after the sample arrives; roll-no regex as a setting | M3 (18 Jan) |
| **D5** | Brand: AIMS logo, colours, mascot, fonts? Can AIMS designers make badge art and illustrations? | Pick one accent and a display font at M2; placeholder badge art | M2 (11 Jan) |
| **A11** | Academic-year rollover date? Automatic, or a manual "confirm rollover" step? | 1 Aug (IST), automatic, with a heads-up notification a week before | M1 |
| **A12** | Non-B.Tech programmes (M.Tech, dual degree, lateral entry): how do they map to tiers? | Use grad year; tech admin overrides | M1 |
| **A4** | After graduation: do alumni keep their DTU email login? Should they be nudged to add a personal Gmail? | Alumni can sign in with any allowlisted email; prompt them before graduation to add a personal one | M1 |
| **A5** | Should anyone external ever log in (faculty advisor, guests)? | No. Could be allowlisted as honorable later | — |
| **A6** | Rough headcount per year (sizes the UI and seeds realistic dev data). | ~60 / 50 / 40 / 30 + alumni | M2 |
| **B2** | After launch, who adds new 1st years? Bulk import after each recruitment drive? | Tech admin CSV import + access requests | M1 |
| **B3** | Any action needing two people (e.g. tech-admin transfer, mass deactivation)? | None; everything audited | — |
| **B4** | Do specific roles expire automatically at year end? | Yes, default expiry = next rollover; granter can override | M1 |
| **C11** | Attendance rules: consequences/thresholds? Online "present" duration threshold? Is "late" a status? Excuse window? | No consequences; present if ≥ max(10 min, 50% of meet); no "late"; excuse window 7 days | M3 |
| **C12** | Events/fest planning: what exactly is tracked? | Minimal: event, organizers, linked tasks/meets, volunteer slots | M7 |
| **C13** | Content calendar: platforms, statuses, does council approve before posting? | Pipeline idea → … → posted; no approval step | M7 |
| **C14** | Minutes/docs: links only, or file uploads? | Links only | M7 |
| **C15** | Who creates each meet type, and who is expected by default? | Council + attendance managers create; audiences as in module 02 §1 | M3 |
| **C16** | Can project showcase pages be public on the internet? | Internal only; per-project public toggle (council) without personal data | M4 |
| **C17** | Can 2nd years (core) create and assign tasks, or only council? | Core can | M6 |
| **D2** | Is it OK that badges like "Showed Up · 25" reveal attendance counts on profiles? | Yes (counts only, never % or absences) | M7 |
| **D6** | Why were past tools (Sheets, Notion) ignored? What would make a 1st year open the app weekly? | Assume: notifications that matter, opportunities, and people discovery | M2 |
| **E5** | Domain (e.g. `aims.dtu.ac.in` or a bought domain)? Any college policy on student data? | Vercel subdomain at first; buy a cheap domain for email sending (Resend needs a verified domain) | M6 |
