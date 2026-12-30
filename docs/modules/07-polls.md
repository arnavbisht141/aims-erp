# Module: Polls and decision records

Replaces "a Google Form for every small decision" [D-026]. Polls are quick input, not formal elections.

## Fields [prototype]
| Field | Notes |
|---|---|
| question (required), description | |
| options | ≥ 2, unique (case-insensitive), ordered |
| resultsVisibility | `always` · `after_vote` · `after_close` |
| audience | all active members (default) or tiers/years [Proposed] |
| closesAt | optional; a poll past `closesAt` counts as closed (computed on read, so no cron needed) |
| status | `open` · `closed` |
| outcome | decision text written when closing ("We're going with Option B, workshop on 14 Feb") |
| createdBy, createdAt, closedAt | |

## Rules
- **Create:** `poll.create` (council, poll manager).
- **Vote:** single choice, **one vote per person, final** ("One vote per person. You can't change it afterwards.") [prototype decision; enforced by a DB unique constraint on (poll, member)].
- Closed polls and invalid options are rejected **on the server**.
- **Results visibility** per [03-rbac.md §5.5](../03-rbac.md): closed → everyone; `always` → everyone; `after_vote` → once you've voted; `after_close` → only after closing. The creator and `poll.view_live_results` holders always see live counts.
- **Ballot privacy:** the API returns counts and the viewer's own choice only. Never who-voted-what. (The FastAPI branch pseudonymised voter IDs with an HMAC; only needed if a vote list is ever returned.)
- **Close:** the creator or `poll.manage_any`, with an optional outcome. Closing notifies voters ("Results are in").
- Results math: percent = round(count / total × 100); "leading" = all options tied at the max when max > 0 [from `lib-selectors.ts` `pollResults`].

## UX
- Poll list: open first (newest), then closed. Each shows a "You voted" / "Not voted yet" chip.
- Voting is one tap on a phone, with a satisfying result-bar animation.
- Closed polls show a **decision record**: final counts, percentages and the outcome text.
- Home shows "Polls waiting for your vote".

## Acceptance criteria
- A second vote by the same member fails at the DB level, even if the UI is bypassed.
- A 1st year who hasn't voted on an `after_vote` poll receives no counts in the response (privacy test).
