# Module: Meets and attendance

**Why it matters:** this replaces the attendance Google Sheet, which was the original pain point. If recording attendance is slower than the sheet, the council won't use it.

## 1. Meets [Confirmed D-017]
| Field | Notes |
|---|---|
| title, description | |
| type | `gbm` · `workshop` · `council` · `year_meet` · `project_meet` · `other` (types editable in settings [Proposed]) |
| mode | `online` · `offline` · `hybrid` |
| startsAt, endsAt | timestamptz; shown in IST |
| location / meetLink | venue text, or Google Meet URL |
| audience | rule defining who is *expected*: `all_active` · `tiers[]` · `years[]` · `project_id` · `custom member list` |
| countsTowardStats | default true; false for optional socials [Proposed] |
| createdBy, status | `scheduled` · `completed` · `cancelled` |
| minutes, docs | see [09-announcements-events-content.md](09-announcements-events-content.md) §4 |

Defaults by type [Proposed]: GBM → all active (not alumni); workshop → chosen years (often 1st years); council → council (+ honorable optional); year meet → chosen years; project meet → that project's team.

**Expected attendees** = audience resolved **when attendance is finalised** (snapshot stored as records), so people who join the society later aren't marked absent for old meets. Alumni are never expected.

Members see upcoming meets on Home ("Up next") with add-to-calendar (`.ics` download and a Google Calendar link) [Proposed]. Creating a meet notifies the audience (in-app; email for GBMs) [D-023].

## 2. Attendance records [Confirmed D-013, D-014]
| Field | Values |
|---|---|
| status | `present` · `absent` (+ `late` [Open C11]) |
| source | `meet_report` (PDF import) · `text_import` · `manual` · `migration` |
| excuseStatus | `none` · `pending` · `accepted` · `rejected` |
| excuseReason | text, written by the member |
| excuseReviewedBy / At / note | |
| durationMinutes | from the online report when available |
| importId | which import produced or last changed it |
| markedBy, updatedAt | |

Display labels (the "visible flag" of D-014): **Present** · **Absent: reason accepted** · **Absent: reason pending** · **Absent: reason rejected** · **Absent: no reason**. Each has a distinct icon and colour, never colour alone.

## 3. Import pipeline [Confirmed D-013, D-018, D-019; design Proposed]
Attendance usually arrives in bulk. Online meets use a **Google Meet browser extension that exports an attendance PDF** [D-018]. Offline meets produce a list the team has already OCR'd or typed (pasted text, any layout) [D-019]. Both go through the same pipeline:

```
 [Upload PDF]  or  [Paste text]
        │
        ▼
   1. Extract    PDF → text (server-side PDF text extraction, not OCR); text → as is
        │
        ▼
   2. Parse      text → candidate rows { raw, name?, email?, rollNo?, durationMin?, joinedAt? }
        │        (one parser per source; pluggable)
        ▼
   3. Match      each candidate → member, with a confidence score
        │
        ▼
   4. Review UI  matched ✅ · needs a pick ⚠️ · unmatched ❓ · expected-but-missing (= absent)
        │        attendance manager fixes, confirms
        ▼
   5. Commit     one transaction: upsert records for the meet; expected-but-missing → absent;
                 save confirmed name→member aliases; audit log; notify absentees ("tell us why")
```

### 3.1 Parsers
- **`meetExtensionPdf`**: format unknown. **A sample PDF is required** [Open D7]. Expect a table of display name, maybe email, join/leave times, and duration. Write the parser against real samples, with fixture-based unit tests. Store the raw extracted text with the import so parsing can be re-run after fixes.
- **`freeText`**: split into lines (and on commas/semicolons if a line holds several names). From each line extract:
  - emails (regex),
  - DTU roll numbers (**format to confirm** [Open D7]; e.g. `2K22/CO/123` or `23/CS/045`). Normalise by uppercasing and stripping spaces; make the regex a setting,
  - the remainder as a name (strip numbering like `1.`, `-`, `•`, ticks, "present", "P").
- Ignore header or noise lines; surface them in review as "ignored lines" so nothing silently disappears.
- **Online duration threshold** [Open C11; default Proposed]: count as present if `duration ≥ max(10 min, 50% of meet length)`. Show borderline rows as "needs a pick". Configurable per meet.

### 3.2 Matching (in order; stop at the first confident match)
1. **Email**: exact match against `member_emails`.
2. **Roll number**: normalised exact match.
3. **Alias**: exact match on `member_aliases.alias` (learned from previous confirmations, e.g. Meet display name "arnav b" → Arnav Bisht).
4. **Name**: normalised exact match (lowercase, collapse whitespace, strip punctuation and diacritics).
5. **Fuzzy**: trigram similarity (Postgres `pg_trgm`, or a JS Jaro–Winkler) against names and aliases within the expected audience first, then all active members. A score ≥ 0.85 with a clear winner (gap ≥ 0.1 to the next) → auto-match, but flagged "fuzzy" in review. Lower or ambiguous → show the top 3 candidates for a pick.
- One member matched by two rows → merge (keep the longest duration).
- Matched members outside the expected audience → present, shown as "extra" (that's fine).

### 3.3 Review UI
- Desktop-friendly but must work on a phone.
- Sections: *Needs attention* first (ambiguous, unmatched, borderline duration), then *Matched*, *Absent (expected but not found)*, *Ignored lines*.
- Each unmatched row has a member search box and an "ignore" option. Confirming a fuzzy or manual match offers **"Remember this name"** (saves an alias).
- A summary bar: "41 present · 12 absent · 2 need you". Commit is disabled until "needs attention" is empty.
- Re-importing for the same meet shows a **diff** against existing records before commit; it never silently overwrites manual edits [Proposed].

### 3.4 Manual marking
Still supported for small meets: an audience list with big Present/Absent toggles, a "Mark everyone present" bulk action **with Undo** (a carried-over prototype pattern), and live counts.

## 4. Excuses [Confirmed D-014]
- An absent member sees a nudge: "Missed *Workshop: PyTorch*? Tell us why." They submit a reason (text, plus an optional category: academic, health, personal, clash, other [Proposed]).
- Window: until 7 days after the meet [Open C11 default].
- Reviewers (`attendance.excuse_review`) accept or reject with an optional note. The member is notified.
- Reason text visibility: [03-rbac.md §5.3](../03-rbac.md).

## 5. Stats [Proposed]
- Per member: attended / expected for meets where `countsTowardStats`, after their join date. **Accepted excuses are excluded from the denominator.** Shown as "17 of 20 meets", plus a per-type breakdown.
- Per meet: headcount, % of expected, list (for permitted viewers).
- Council view: a member × meet grid (desktop), with filters for year/tier/type and CSV export.
- Consequences (thresholds, warnings) are [Open C11]. Build none, but make a "below X%" filter possible.
- Attendance milestones feed badges (e.g. 5, 10, 25, 50 meets) [D-028]. **Never** streaks.

## 6. Migration of past attendance [Confirmed D-033]
A tech-admin CSV import (`meet title, date, type, member email or roll no, status`). It creates historical meets and records with `source = migration`, through the same matching and review step.

## 7. Permissions
See [03-rbac.md](../03-rbac.md): `meet.*`, `attendance.*`, `minutes.write`. Attendance managers are a specific role [D-005].

## 8. Acceptance criteria
- Paste a 60-name messy list → review → commit in under 3 minutes, with no unmatched rows left silently.
- A second import of the same list makes no duplicate records.
- A 1st year sees only their own records anywhere in the app (privacy test).
- A core member sees everyone's present/absent and excuse flags, but not reason text.
- An absent member can submit a reason within the window, and not after it.
- All writes are audited (who changed whose record, from what to what).
