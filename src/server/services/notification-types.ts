/**
 * Event → channel table (docs/modules/10 §1). The email decision lives here and only here.
 * `category` is what members toggle in settings; in-app is always on.
 */
export type EmailMode = "immediate" | "digest" | "none";

export const NOTIFICATION_CATEGORIES = {
  tasks: "Tasks and learning",
  projects: "Projects and join requests",
  meets: "Meets",
  attendance: "Attendance",
  opportunities: "Opportunity reminders",
  collab: "Collab interest",
  announcements: "Important announcements",
  polls: "Polls",
  mentions: "Mentions",
  badges: "Badges",
  roles: "Roles",
  admin: "Admin queue",
} as const;
export type NotificationCategory = keyof typeof NOTIFICATION_CATEGORIES;

export const NOTIFICATION_TYPES = {
  "task.assigned": { category: "tasks", email: "digest" },
  "learning.assigned": { category: "tasks", email: "digest" },
  "project.join_request": { category: "projects", email: "immediate" },
  "project.join_decided": { category: "projects", email: "immediate" },
  "project.proposal_decided": { category: "projects", email: "immediate" },
  "project.proposed": { category: "projects", email: "digest" },
  "meet.scheduled": { category: "meets", email: "digest" },
  "attendance.absent": { category: "attendance", email: "digest" },
  "attendance.excuse_decided": { category: "attendance", email: "none" },
  "opportunity.closing": { category: "opportunities", email: "digest" },
  "collab.interest": { category: "collab", email: "immediate" },
  "announcement.important": { category: "announcements", email: "immediate" },
  "poll.open": { category: "polls", email: "none" },
  "poll.closed": { category: "polls", email: "none" },
  "comment.mention": { category: "mentions", email: "digest" },
  "badge.earned": { category: "badges", email: "none" },
  "role.changed": { category: "roles", email: "immediate" },
  "resource.reviewed": { category: "tasks", email: "none" },
  "access.requested": { category: "admin", email: "none" },
} as const satisfies Record<string, { category: NotificationCategory; email: EmailMode }>;

export type NotificationType = keyof typeof NOTIFICATION_TYPES;
