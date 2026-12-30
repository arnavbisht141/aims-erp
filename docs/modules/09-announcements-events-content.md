# Module: Announcements, events, content calendar, minutes and docs

All four are launch modules [D-034], but their details were **not** elicited yet ([Open C12, C13, C14]). Build the minimal versions below; they are the first candidates for the cut list if time runs short ([10-build-plan.md](../10-build-plan.md)).

## 1. Announcements feed [Confirmed D-034; details Proposed]
- Posted by `announcement.post` (council, announcer role).
- Fields: title, body (markdown-lite), audience (all, or tiers/years), `pinned`, `important` (also sends email), optional link/CTA button, optional cover image.
- Home shows pinned items first, then newest. A "new" dot shows until seen.
- **Reactions:** a small fixed set (e.g. 🔥 👏 😂 🎉 👀), one per person per emoji. Counts are visible. Comments are optional [Proposed: on].
- Celebration posts (opportunity wins, projects shipped) appear here as an auto-generated "Wins" type, only with the member's consent.

## 2. Events / fest planning [Confirmed D-034; details Open C12]
For bigger things than a meet (fests, hackathons AIMS hosts, workshops series).
- Fields: name, dates, venue, description, status (`planning` · `live` · `done`), organizers (members with `event.manage` or listed organizers).
- Linked **tasks** (reuse the Tasks module with an event context) and linked **meets** (planning meets, the event sessions themselves).
- **Volunteer slots:** "Registration desk, 14 Feb 10:00–13:00, needs 4". Members sign up and cancel; organizers see the roster. Volunteering can feed a contribution badge [D-028].
- Budget, sponsors and inventory are **out of scope** for v1.

## 3. Content calendar [Confirmed D-034; details Open C13]
For reel/social managers (specific role `reel_manager` [D-005]).
- Content item: title, platform (`instagram_reel` · `instagram_post` · `instagram_story` · `linkedin` · `x` · `youtube` · `other`), planned publish date, status pipeline `idea → scripting → shooting → editing → review → scheduled → posted`, owner, collaborators, brief/script (text or Drive link), final post URL, linked event or project.
- Views: **calendar** (month/week) and **board** (columns by status, drag on desktop, a status menu on mobile).
- Everyone can view [Proposed]; `content.manage` edits. A "review" step needing council approval is [Open C13].

## 4. Minutes and documents on meets [Confirmed D-034; storage Open C14]
- Each meet can have **minutes** (markdown, written by `minutes.write` holders or the meet creator) and **linked documents** (title + URL: slides, Drive folders, recordings).
- **Action items** in the minutes can be turned into tasks with one tap [Proposed].
- **Decisions** recorded in minutes can be listed on a "Decisions" page together with closed-poll outcomes [Proposed].
- v1 stores **links only**, with no file uploads [Proposed default for C14], to avoid storage cost and handover burden.
- Visibility follows the meet's visibility.
