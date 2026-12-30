# 06. Data Model [Proposed]

Postgres (Neon) via Drizzle. Written as tables, not code, so the new session writes the schema idiomatically for the current Drizzle version.

**Conventions**
- Primary keys: `uuid` default `gen_random_uuid()` for app tables. Better Auth tables use whatever the Better Auth Drizzle adapter generates.
- Every table has `created_at timestamptz default now()`; mutable tables also have `updated_at`.
- Times are stored UTC (`timestamptz`) and displayed in `Asia/Kolkata`. Pure dates (due dates) use the `date` type.
- Enums: Postgres enums for stable sets (status pipelines); `text` + a check constraint, or a lookup table, for anything admins can edit (meet types, topics, role keys).
- Soft delete only where history matters (`deleted_at`); otherwise hard delete with FK cascades as noted.
- Extensions: `pg_trgm` (fuzzy name matching, search) [Verify it is available on Neon, it normally is].

---

## 1. Identity and access
| Table | Key columns | Constraints / notes |
|---|---|---|
| `user`, `session`, `account`, `verification` | Better Auth managed | add `user.member_id uuid → members.id` (custom field) |
| `members` | id, name, pronouns, avatar_url, bio, grad_year int, roll_no, phone, phone_visible bool default false, title (e.g. "Co-head"), status enum(`active`,`alumni`,`inactive`), is_tech_admin bool default false, tier_override enum(tier) null, tier_override_reason, tier_override_until, open_to_collab bool, onboarded_at, last_seen_at | unique(roll_no) where not null |
| `member_emails` | id, member_id, email (lowercased), is_primary | **unique(email)**; at least one per member |
| `member_skills` / `member_interests` | member_id, label (normalised) | pk(member_id, label); index(label) for "who knows X". (A `text[]` column is acceptable too, but separate rows make search and matching easier.) |
| `member_links` | id, member_id, platform enum(`github`,`linkedin`,`leetcode`,`codeforces`,`kaggle`,`portfolio`,`other`), url | |
| `member_aliases` | id, member_id, alias (normalised), source (`attendance_import`), created_by | unique(alias); learned names from attendance imports |
| `access_requests` | id, email, name, grad_year, message, status (`pending`,`approved`,`declined`), decided_by, decided_at | |
| `role_definitions` | key (pk, slug), label, description, permissions text[], color, icon, is_system bool | permissions validated against the code catalogue on write |
| `member_roles` | id, member_id, role_key, scope null, granted_by, granted_at, expires_at null, revoked_at null, revoked_by | partial unique(member_id, role_key, scope) where revoked_at is null |
| `settings` | key (pk), value jsonb, updated_by | rollover date, thresholds, excuse window, roll-no regex, meet types, topics |
| `audit_log` | id, actor_member_id, action, entity_type, entity_id, before jsonb, after jsonb, created_at | append-only; index(entity_type, entity_id), index(actor_member_id), index(created_at) |

## 2. Meets and attendance
| Table | Key columns | Constraints / notes |
|---|---|---|
| `meets` | id, title, description, type, mode enum(`online`,`offline`,`hybrid`), starts_at, ends_at, location, meet_link, audience jsonb (`{kind:'all'\|'tiers'\|'years'\|'project'\|'custom', ...}`), project_id null, counts_toward_stats bool, status enum(`scheduled`,`completed`,`cancelled`), created_by, finalized_at | index(starts_at) |
| `meet_custom_audience` | meet_id, member_id | only for audience kind `custom` |
| `attendance_records` | id, meet_id, member_id, status enum(`present`,`absent`,`late`?), source enum(`meet_report`,`text_import`,`manual`,`migration`), duration_minutes, excuse_status enum(`none`,`pending`,`accepted`,`rejected`) default `none`, excuse_reason, excuse_category, excuse_submitted_at, excuse_reviewed_by, excuse_reviewed_at, excuse_review_note, import_id null, marked_by, updated_at | **unique(meet_id, member_id)**; index(member_id) |
| `attendance_imports` | id, meet_id, source enum(`meet_pdf`,`text`,`csv_migration`), raw_text, file_name, parsed jsonb (candidate rows + match results), status enum(`draft`,`committed`,`discarded`), created_by, committed_by, committed_at | keeps the raw input for re-parsing and audit |
| `meet_documents` | id, meet_id, title, url, kind (`minutes`,`slides`,`recording`,`folder`,`other`) | |
| `meet_minutes` | meet_id (pk), body_md, updated_by, updated_at | |

## 3. Projects and collaboration
| Table | Key columns | Constraints / notes |
|---|---|---|
| `projects` | id, slug, title, tagline, description_md, kind enum(`independent`,`assigned`,`research`), status enum(`proposed`,`rejected`,`active`,`paused`,`completed`,`archived`), rejection_reason, cover_url, showcase_summary, outcome, is_public bool, proposed_by, approved_by, approved_at, started_at, completed_at | unique(slug) |
| `project_members` | project_id, member_id, role enum(`lead`,`member`,`mentor`), role_title (e.g. "Frontend"), joined_at, left_at | pk(project_id, member_id) where left_at is null |
| `project_tags` | project_id, label | |
| `project_links` | id, project_id, kind (`repo`,`demo`,`paper`,`design`,`docs`,`other`), url, label | |
| `project_roles` (open roles) | id, project_id, title, skills text[], slots int, status enum(`open`,`filled`,`closed`) | |
| `join_requests` | id, project_id, project_role_id null, member_id, message, status enum(`pending`,`accepted`,`declined`,`withdrawn`), decided_by, decided_at | partial unique(project_id, member_id) where status='pending' |
| `project_milestones` | id, project_id, title, due_date, done_at | |
| `project_updates` | id, project_id, author_id, body_md, created_at | |
| `collab_posts` | id, author_id, kind enum(`teammates_for_project`,`research_partner`,`hackathon_team`,`study_buddy`,`other`), title, body, skills text[], commitment, project_id null, opportunity_id null, status enum(`open`,`closed`), expires_at | index(status, expires_at) |
| `collab_interests` | post_id, member_id, note, created_at | pk(post_id, member_id) |

## 4. Opportunities
| Table | Key columns | Constraints / notes |
|---|---|---|
| `opportunities` | id, title, organisation, type enum, link, deadline null, location_kind enum(`remote`,`onsite`,`hybrid`), location_text, eligibility_text, eligible_years int[], stipend_text, description_md, tags text[], posted_by, hidden_at, hidden_by, hidden_reason | index(deadline); index on link for the duplicate check |
| `opportunity_saves` | opportunity_id, member_id, created_at | pk(opportunity_id, member_id) |
| `opportunity_applications` | id, opportunity_id, member_id, status enum(`applied`,`shortlisted`,`selected`,`rejected`,`withdrawn`), share_publicly bool, updated_at | unique(opportunity_id, member_id) |
| `opportunity_reports` | opportunity_id, member_id, reason | |

## 5. Resources and learning
| Table | Key columns | Constraints / notes |
|---|---|---|
| `resources` | id, title, description, url, type enum, topic (from settings list), note, review_status enum(`published`,`pending_review`,`declined`), decline_reason, submitted_by, reviewed_by, reviewed_at | index(review_status), index(topic) |
| `resource_bookmarks` | resource_id, member_id | pk |
| `learning_items` | id, member_id, kind enum(`resource`,`item`), resource_id null, title, due_date, status enum(`not_started`,`in_progress`,`completed`), assigned_by, updated_at | partial unique(member_id, resource_id) where resource_id not null |

## 6. Tasks, comments, polls
| Table | Key columns | Constraints / notes |
|---|---|---|
| `tasks` | id, title, description, assignee_id, created_by, status enum(`todo`,`in_progress`,`done`), due_date, context_type null, context_id null, completed_at | index(assignee_id, status) |
| `comments` | id, parent_type enum, parent_id, author_id, body, edited_at, deleted_at, deleted_by | index(parent_type, parent_id) |
| `mentions` | comment_id, member_id | |
| `polls` | id, question, description, results_visibility enum, audience jsonb, closes_at, status enum(`open`,`closed`), outcome, created_by, closed_at | |
| `poll_options` | id, poll_id, label, position | unique(poll_id, lower(label)) |
| `poll_votes` | id, poll_id, option_id, member_id, voted_at | **unique(poll_id, member_id)**; the option must belong to the poll (check in a transaction, or a composite FK on (poll_id, option_id)) |

## 7. Announcements, events, content
| Table | Key columns | Constraints / notes |
|---|---|---|
| `announcements` | id, title, body_md, kind enum(`normal`,`win`), audience jsonb, pinned, important, cta_label, cta_url, cover_url, author_id | |
| `announcement_reactions` | announcement_id, member_id, emoji | pk(all three); emoji from a fixed set |
| `announcement_reads` | announcement_id, member_id, read_at | for "new" dots (optional) |
| `events` | id, name, description_md, starts_on, ends_on, venue, status enum(`planning`,`live`,`done`), created_by | |
| `event_organizers` | event_id, member_id | |
| `volunteer_slots` | id, event_id, title, starts_at, ends_at, capacity | |
| `volunteer_signups` | slot_id, member_id, created_at | pk(slot_id, member_id); capacity enforced in a transaction |
| `content_items` | id, title, platform enum, planned_for timestamptz, status enum(`idea`,`scripting`,`shooting`,`editing`,`review`,`scheduled`,`posted`), owner_id, brief, asset_url, post_url, event_id null, project_id null | index(planned_for) |
| `content_collaborators` | content_item_id, member_id | |

## 8. Notifications and badges
| Table | Key columns | Constraints / notes |
|---|---|---|
| `notifications` | id, recipient_id, type, title, body, link, actor_id, entity_type, entity_id, read_at, emailed_at | index(recipient_id, read_at) |
| `notification_prefs` | member_id, category, email_enabled | pk(member_id, category) |
| `digest_runs` | member_id, run_date, sent_at | pk(member_id, run_date): idempotent daily digest |
| `badges` | key (pk), name, description, art_url, category, kind enum(`auto`,`manual`), rule jsonb, is_active | |
| `member_badges` | id, member_id, badge_key, level int null, awarded_by null, message, awarded_at, celebrated_at | unique(member_id, badge_key, level) |

## 9. What changed vs. the old schema (`reference/prototype-nextjs/db-schema.ts`)
- `members.role` and `members.tier` (with an 8-value enum mixing old and new names) → **removed**. The tier is computed from `grad_year` + override.
- `members.password_hash` → **removed** (Google only). The custom `sessions` table → replaced by Better Auth's.
- `member_capabilities` (free-text capability keys) → `role_definitions` + `member_roles`.
- `attendance_sessions` → `meets` (with type, mode, audience). Records gain `source`, excuse fields and `import_id`. The `not_marked` status is dropped (records exist only once finalised).
- `progress_items` + `resource_assignments` → unified `learning_items`.
- `invitations` → replaced by direct allowlisting (`member_emails`) + `access_requests`.
- New: projects, collab, opportunities, events, content, badges, notifications, settings.
