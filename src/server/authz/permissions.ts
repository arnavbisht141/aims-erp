import type { Tier } from "@/lib/tiers";

/**
 * The permission catalogue (docs/03-rbac.md §4). Permissions are code constants because code checks
 * them. Tiers and specific roles map onto them. If this file changes, the matrix test changes in the
 * same PR (tests/unit/authz/permission-matrix.test.ts).
 */
export const PERMISSIONS = [
  // People
  "people.view",
  "profile.edit_own",
  // Meets and attendance
  "meet.view",
  "meet.create",
  "meet.manage_any",
  "attendance.view_own",
  "attendance.view_all",
  "attendance.record",
  "attendance.excuse_submit",
  "attendance.excuse_review",
  "attendance.excuse_view_reason",
  "minutes.write",
  // Projects and collabs
  "project.view",
  "project.propose",
  "project.view_proposals",
  "project.approve",
  "project.create_assigned",
  "project.manage_any",
  "project.mentor",
  "project.request_join",
  "collab.post",
  "showcase.publish_public",
  // Opportunities
  "opportunity.post",
  "opportunity.moderate",
  "opportunity.view_applications",
  // Resources and learning
  "resource.suggest",
  "resource.review",
  "resource.assign",
  "resource.manage_categories",
  "learning.view_all",
  "learning.manage",
  // Tasks
  "task.create",
  "task.view_all",
  "task.manage_any",
  // Polls
  "poll.vote",
  "poll.create",
  "poll.manage_any",
  "poll.view_live_results",
  // Announcements, events, content
  "announcement.post",
  "event.view",
  "event.manage",
  "event.volunteer",
  "content.view",
  "content.manage",
  // Comments
  "comment.post",
  "comment.moderate",
  // Badges
  "badge.award",
  "badge.manage_catalog",
  // Administration
  "roles.grant",
  "roles.define",
  "audit.view",
  "members.manage",
  "tier.override",
  "techadmin.manage",
  "settings.manage",
  "data.import",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const PERMISSION_SET: ReadonlySet<string> = new Set(PERMISSIONS);
export function isPermission(value: string): value is Permission {
  return PERMISSION_SET.has(value);
}

/** Only the tech admin holds these, and only a tech admin may put them in a role (03 §7.2). */
export const ADMIN_ONLY: readonly Permission[] = [
  "members.manage",
  "tier.override",
  "techadmin.manage",
  "settings.manage",
  "data.import",
];

const BASELINE: Permission[] = [
  "people.view",
  "profile.edit_own",
  "meet.view",
  "attendance.view_own",
  "attendance.excuse_submit",
  "project.view",
  "project.propose",
  "project.request_join",
  "collab.post",
  "opportunity.post",
  "resource.suggest",
  "poll.vote",
  "event.view",
  "event.volunteer",
  "content.view",
  "comment.post",
];

/** What each tier grants by itself. "R" cells in the doc are absent here: they come from specific roles. */
export const TIER_GRANTS: Record<Tier, ReadonlySet<Permission>> = {
  // 1st years: take part, learn, propose, post opportunities [D-022].
  member: new Set(BASELINE),
  // 2nd years: do the work, see attendance [D-015], help 1st years learn. Task creation is Open C17 (default: yes).
  core: new Set<Permission>([
    ...BASELINE,
    "attendance.view_all",
    "project.view_proposals",
    "resource.assign",
    "learning.view_all",
    "learning.manage",
    "task.create",
  ]),
  // 3rd years: every permission except the tech-admin-only five [D-012].
  council: new Set(PERMISSIONS.filter((p) => !ADMIN_ONLY.includes(p))),
  // 4th years + alumni: view everything, comment, mentor; no day-to-day operations [D-029].
  honorable: new Set<Permission>([
    ...BASELINE,
    "attendance.view_all",
    "attendance.excuse_view_reason",
    "project.view_proposals",
    "project.mentor",
    "opportunity.view_applications",
    "learning.view_all",
    "task.view_all",
    "poll.view_live_results",
  ]),
};

export type StarterRole = {
  key: string;
  label: string;
  description: string;
  permissions: Permission[];
  color: string;
  icon: string;
};

/** Seeded specific roles (03 §3). Council can edit them later, within the escalation rules. */
export const STARTER_ROLES: StarterRole[] = [
  {
    key: "attendance_manager",
    label: "Attendance manager",
    description: "Creates meets, imports and fixes attendance, reviews excuses.",
    permissions: [
      "meet.create",
      "meet.manage_any",
      "attendance.record",
      "attendance.view_all",
      "attendance.excuse_review",
      "attendance.excuse_view_reason",
    ],
    color: "teal",
    icon: "clipboard-check",
  },
  {
    key: "reel_manager",
    label: "Reel manager",
    description: "Runs the content calendar.",
    permissions: ["content.manage"],
    color: "rose",
    icon: "clapperboard",
  },
  {
    key: "event_organizer",
    label: "Event organizer",
    description: "Plans events, schedules meets and hands out tasks.",
    permissions: ["event.manage", "meet.create", "task.create"],
    color: "amber",
    icon: "calendar-range",
  },
  {
    key: "resource_curator",
    label: "Resource curator",
    description: "Reviews suggestions, assigns resources, edits topics.",
    permissions: ["resource.review", "resource.assign", "resource.manage_categories"],
    color: "green",
    icon: "library",
  },
  {
    key: "opportunity_curator",
    label: "Opportunity curator",
    description: "Edits or hides opportunity posts.",
    permissions: ["opportunity.moderate"],
    color: "sky",
    icon: "briefcase",
  },
  {
    key: "poll_manager",
    label: "Poll manager",
    description: "Creates and closes polls.",
    permissions: ["poll.create", "poll.manage_any"],
    color: "violet",
    icon: "vote",
  },
  {
    key: "announcer",
    label: "Announcer",
    description: "Posts, pins and edits announcements.",
    permissions: ["announcement.post"],
    color: "orange",
    icon: "megaphone",
  },
  {
    key: "minutes_keeper",
    label: "Minutes keeper",
    description: "Writes minutes and links docs on meets.",
    permissions: ["minutes.write"],
    color: "slate",
    icon: "notebook-pen",
  },
];

/** Friendly labels for the admin UI. */
export const PERMISSION_GROUPS: { label: string; prefixes: string[] }[] = [
  { label: "People", prefixes: ["people.", "profile."] },
  { label: "Meets and attendance", prefixes: ["meet.", "attendance.", "minutes."] },
  { label: "Projects and collabs", prefixes: ["project.", "collab.", "showcase."] },
  { label: "Opportunities", prefixes: ["opportunity."] },
  { label: "Resources and learning", prefixes: ["resource.", "learning."] },
  { label: "Tasks", prefixes: ["task."] },
  { label: "Polls", prefixes: ["poll."] },
  { label: "Announcements, events, content", prefixes: ["announcement.", "event.", "content."] },
  { label: "Comments and badges", prefixes: ["comment.", "badge."] },
  {
    label: "Administration",
    prefixes: ["roles.", "audit.", "members.", "tier.", "techadmin.", "settings.", "data."],
  },
];
