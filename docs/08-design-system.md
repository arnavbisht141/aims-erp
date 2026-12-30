# 08. Design System and UX Direction

**Brief from the product owner:** "completely professional, clean, non-slop, and Gen-Z friendly, with good graphics and mobile friendly" [D-040]. Also "fun, informal and easy to access … to ensure adoption and regular use by all members" [D-003]. Brand colours and logo are **to be picked at build start** [D-037, Open D5].

The old docs pushed "Quietly Sharp, no gamification", which conflicts with this brief. **Ignore them.** The old UI is not a visual reference.

---

## 1. Design principles
1. **Clean first, fun second, never noisy.** A calm, well-spaced base with sharp hierarchy. Personality comes from type, copy, illustrations and moments of celebration, not from decorating every surface.
2. **Phone in one hand.** Design at 390px first. Primary actions sit in the thumb zone, tap targets are ≥ 44px, sheets replace modals, nothing needs hover.
3. **Answer "what's for me right now?"** Every screen leads with what the viewer needs to do or would enjoy, not with admin stats.
4. **Make people look good.** Profiles, badges and the project showcase are what members share. They should look screenshot-worthy.
5. **Fast feels fun.** Optimistic updates, instant feedback, skeletons rather than spinners, and no blocking splash screens.
6. **One system.** A small set of tokens and components, used everywhere and never one-off.

## 2. Anti-slop rules (hard "no")
Things that make a UI look AI-generated or templated. Reject them in review:
- Purple/blue/pink gradients, gradient text, glows, glassmorphism, floating blurred blobs.
- Emoji used as UI icons or section labels (emoji are fine in user content, reactions and copy accents, sparingly).
- "✨ New", sparkle/AI icons, pulsing dots, shimmering borders.
- ALL-CAPS letter-spaced micro-labels on everything.
- A default dashboard of 4 identical stat cards; cards inside cards inside cards.
- Everything rounded to 24px, heavy drop shadows on every card, borders *and* shadows *and* backgrounds at once.
- More than one accent colour competing; random colours per section.
- Generic copy ("Welcome back, User!", "Seamless", "Elevate", "Unlock", "Empower") and lorem ipsum.
- Centred-everything layouts and hero sections inside an app.
- Uneven spacing. Use the scale (§4), always.

If design skills (`frontend-design`, `impeccable`, `unslop`) are available in the session, run UI work through them.

## 3. Personality and voice
- **Tone:** a friendly senior who's good at what they do. Casual, short, a bit witty, never cringe, never corporate.
- Second person, sentence case, contractions. Emoji at most one per message, at the end.
- Examples:
  - Empty meets: "No meets this week. Go build something."
  - Not on allowlist: "You're not on the AIMS list yet. Signed in with the wrong Google account?"
  - Excuse nudge: "Missed Thursday's workshop? Tell us why. Takes 10 seconds."
  - Vote recorded: "Vote's in. Results drop when the poll closes."
  - Project approved: "Your project's live 🚀 Time to recruit."
  - Error: "That didn't go through. Try again in a sec." (details go to logs, never to the user)
- Celebrate real achievements (badge, project shipped, internship selected). Don't celebrate trivial clicks.

## 4. Visual foundations [Proposed structure; brand values TBD]
**Colour** as semantic tokens (CSS variables via Tailwind v4 `@theme`), light **and** dark both first-class (default: follow the system):
```
--bg  --surface  --surface-raised  --border  --border-strong
--fg  --fg-muted  --fg-subtle
--accent  --accent-fg  --accent-soft        ← ONE brand accent (pick at build start)
--success  --warning  --danger  --info (+ -soft variants)
--tier-member  --tier-core  --tier-council  --tier-honorable   ← used only for tier chips/rings
```
- Neutrals carry 90% of the UI. The accent is for primary actions, focus and key highlights only.
- Honorable gets a special treatment (e.g. a gold-ish ring or a foil-style badge). It's the most-respected tier, so make it feel earned.
- Check every text/background pair at WCAG AA (4.5:1 body, 3:1 large text and UI). Never use colour alone for status.

**Type:** two families max via `next/font`.
- UI/body: a clean grotesk with good numerals (e.g. Geist, Inter or similar).
- Display: something with character for page titles, profile names and celebration moments (e.g. Bricolage Grotesque, Space Grotesk, Clash/Cabinet Grotesk). Pick at build start.
- Scale (mobile → desktop): 12 / 14 / 16 (body) / 18 / 22 / 28 / 36. Tabular numerals for counts, dates and stats.

**Spacing:** a 4px base; use 4, 8, 12, 16, 24, 32, 48, 64 only. Page gutter 16px mobile, 24–32px desktop.

**Radius:** 8 (controls), 12 (cards), 999 (chips/avatars). **Elevation:** a border for most surfaces; shadow only for floating layers (sheets, popovers, toasts).

## 5. Graphics (the "good graphics" part)
Pick **one** illustration style and use it consistently. Ideal: commission or co-create with AIMS's own design/PR/reel members (ownership drives adoption).
- **Badge art:** a cohesive sticker-style set (same stroke, palette and lighting). Badges are the most-shared graphic.
- **Empty states and onboarding:** small spot illustrations or a simple **mascot** [Open D5]. Avoid generic stock blobs.
- **Project covers:** if no image is uploaded, generate a deterministic cover from the project slug (pattern/shape composition in brand colours, not a gradient blob) so the showcase never looks broken.
- **Avatars:** Google photo; fallback initials on a deterministic tint from the neutral/brand palette.
- **Icons:** one set (Lucide or Phosphor), one stroke weight, 20px default.
- Optimise all art (SVG where possible) and keep the bundle small.

## 6. Layout and navigation
**Mobile:** a bottom tab bar with 5 items: **Home · Meets · Projects · Opportunities · Me**. "Me" holds the profile plus a menu for People, Resources, Tasks, Polls, Events, Content, Learning, Notifications, Settings and Admin (if permitted). A notification bell sits in the top bar. A "+" create button (sheet with: propose project, post opportunity, collab post, suggest resource, plus permitted admin actions) [Proposed].

**Desktop:** a collapsible left sidebar with all sections, a top bar with search (⌘K command palette [Proposed]), bell and avatar. Content max-width around 1100px; admin tables can go wider.

### Home (the most important screen) [Proposed]
Not a KPI dashboard. A personal feed, top to bottom:
1. Greeting with the name and a contextual line ("2 things need you today").
2. **Up next:** the next meet you're expected at (time, place or link, add-to-calendar).
3. **Needs you:** actionable rows such as vote, submit an excuse, join requests to decide, tasks due, saved opportunities closing soon. Each row resolves in one or two taps.
4. **For you:** collab posts matching your skills, new opportunities, projects with open roles.
5. **Announcements** (pinned first) and **Wins** (projects shipped, internships).
6. A badge celebration, if a new one was earned.
Council/admin sees an extra compact "Run the society" section (pending proposals, imports to review, excuse queue), still below their own personal items.

### Patterns
- **Lists:** compact rows on mobile, cards or a grid on desktop. Filters in a sheet on mobile, inline on desktop. Always show a result count and "Clear filters".
- **Details:** full page on mobile; a side sheet over the list on desktop where useful (tasks).
- **Forms:** single column on mobile, sticky submit at the bottom, inline validation with friendly messages (carried-over copy, e.g. "Enter a full web address starting with https://").
- **Destructive or bulk actions:** confirm only when irreversible. Otherwise act immediately with an **Undo** toast (the attendance "Mark everyone present" + Undo pattern from the prototype).
- **States:** every list has loading (skeleton), empty (illustration + helpful line + action), error (retry) and "not for you" (friendly, explains who can see it) states.

## 7. Motion
- Purposeful only: feedback (press, toggle), continuity (sheet open, list reorder with layout animation) and celebration (badge, ship, win).
- Durations 120–200ms for UI and 300–500ms for celebrations; ease-out or gentle springs.
- Confetti or particles only for real milestones, short, and **off under `prefers-reduced-motion`** (all motion degrades to instant/opacity).
- No smooth-scroll libraries, parallax, splash screens or scroll-triggered reveals on app pages. (The old app had a splash, Lenis, parallax and about 25 keyframe animations, which was heavy on phones.)

## 8. Component inventory (build once, use everywhere)
Button, IconButton, Input, Textarea, Select/Combobox (member picker with avatars), ChipInput (skills/tags), Switch, Checkbox, RadioCards, DatePicker, Sheet/Drawer, Dialog, Popover, Toast (with action), Tabs, SegmentedControl, Avatar, AvatarStack, TierChip, RoleChip, StatusBadge (attendance/task/project/content states, icon + text), DeadlineBadge ("closes in 3 days"), ProgressRing, EmptyState, Skeleton, PageHeader, SectionHeader, ListRow, Card, StatBlock (sparingly), CommentThread, ReactionBar, BadgeTile, ProjectCard, OpportunityCard, MeetCard, PersonRow/PersonCard, FilterBar/FilterSheet, CommandPalette, BottomNav, Sidebar.

## 9. Accessibility
- WCAG 2.2 AA. Visible focus rings, full keyboard support (shadcn/Radix helps), labels on every input, `aria-live` for result counts and toasts.
- Status = icon + text + colour. Respect reduced motion and the OS text size (no fixed heights that clip text).
- Test with a screen reader on the key flows: sign-in, vote, submit excuse, propose project.
