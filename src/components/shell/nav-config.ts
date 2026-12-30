import type { Permission } from "@/server/authz/permissions";

/**
 * Every section of the app. Routes here are the contract between the shell and the feature modules.
 * `permission` only hides the link; each page still checks on the server.
 */
export type NavItem = {
  href: string;
  label: string;
  icon: string;
  permission?: Permission;
  anyOf?: Permission[];
};

export const PRIMARY_NAV: NavItem[] = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/meets", label: "Meets", icon: "calendar" },
  { href: "/projects", label: "Projects", icon: "rocket" },
  { href: "/opportunities", label: "Opportunities", icon: "briefcase" },
];

export const SECONDARY_NAV: NavItem[] = [
  { href: "/collab", label: "Collab board", icon: "users-round" },
  { href: "/people", label: "People", icon: "contact" },
  { href: "/resources", label: "Resources", icon: "library" },
  { href: "/learning", label: "Learning", icon: "graduation-cap" },
  { href: "/tasks", label: "Tasks", icon: "list-checks" },
  { href: "/polls", label: "Polls", icon: "vote" },
  { href: "/announcements", label: "Announcements", icon: "megaphone" },
  { href: "/events", label: "Events", icon: "calendar-range", permission: "event.view" },
  { href: "/content", label: "Content calendar", icon: "clapperboard", permission: "content.view" },
];

export const ADMIN_PERMISSIONS: Permission[] = [
  "members.manage",
  "roles.grant",
  "roles.define",
  "audit.view",
  "tier.override",
  "techadmin.manage",
  "settings.manage",
  "data.import",
];

export const ADMIN_NAV: NavItem = {
  href: "/admin",
  label: "Admin",
  icon: "shield",
  anyOf: ADMIN_PERMISSIONS,
};

/** The "+" create sheet (docs/08 §6). */
export const CREATE_ACTIONS: (NavItem & { description: string })[] = [
  {
    href: "/projects/new",
    label: "Propose a project",
    description: "Pitch it, council approves",
    icon: "rocket",
    permission: "project.propose",
  },
  {
    href: "/opportunities/new",
    label: "Post an opportunity",
    description: "Internship, hackathon, research…",
    icon: "briefcase",
    permission: "opportunity.post",
  },
  {
    href: "/collab/new",
    label: "Find teammates",
    description: "Post on the collab board",
    icon: "users-round",
    permission: "collab.post",
  },
  {
    href: "/resources/new",
    label: "Suggest a resource",
    description: "Goes to review first",
    icon: "library",
    permission: "resource.suggest",
  },
  {
    href: "/meets/new",
    label: "Schedule a meet",
    description: "GBM, workshop, council…",
    icon: "calendar",
    permission: "meet.create",
  },
  {
    href: "/polls/new",
    label: "Create a poll",
    description: "Quick decision, no Google Form",
    icon: "vote",
    permission: "poll.create",
  },
  {
    href: "/tasks/new",
    label: "Assign a task",
    description: "Who's doing what by when",
    icon: "list-checks",
    permission: "task.create",
  },
  {
    href: "/announcements/new",
    label: "Post an announcement",
    description: "Pinned, important, or a win",
    icon: "megaphone",
    permission: "announcement.post",
  },
];

export function visible(item: NavItem, perms: ReadonlySet<string>): boolean {
  if (item.permission && !perms.has(item.permission)) return false;
  if (item.anyOf && !item.anyOf.some((p) => perms.has(p))) return false;
  return true;
}

export function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
