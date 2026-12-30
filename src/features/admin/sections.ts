import type { Permission } from "@/server/authz/permissions";

/**
 * Admin console sections (docs/modules/11). `anyOf` only decides what the index shows: every page
 * checks its own permission on the server and renders <NotForYou> otherwise.
 */
export type AdminSection = {
  key: string;
  href: string;
  label: string;
  description: string;
  icon:
    | "users"
    | "inbox"
    | "layers"
    | "badge"
    | "key"
    | "upload"
    | "scroll"
    | "settings"
    | "activity"
    | "handshake"
    | "award";
  anyOf: Permission[];
  who: string;
};

export const ADMIN_SECTIONS: AdminSection[] = [
  {
    key: "members",
    href: "/admin/members",
    label: "Members and allowlist",
    description: "Add people, import the roster, manage emails, deactivate.",
    icon: "users",
    anyOf: ["members.manage"],
    who: "tech admins",
  },
  {
    key: "access",
    href: "/admin/access-requests",
    label: "Access requests",
    description: "People who signed in but weren't on the list yet.",
    icon: "inbox",
    anyOf: ["members.manage"],
    who: "tech admins",
  },
  {
    key: "roles",
    href: "/admin/roles",
    label: "Roles",
    description: "Who holds what, until when. Create roles within your own powers.",
    icon: "key",
    anyOf: ["roles.grant", "roles.define"],
    who: "the council",
  },
  {
    key: "badges",
    href: "/admin/badges",
    label: "Badges",
    description: "Give someone a shout-out badge. See the catalogue.",
    icon: "award",
    anyOf: ["badge.award", "badge.manage_catalog"],
    who: "the council",
  },
  {
    key: "health",
    href: "/admin/health",
    label: "Society health",
    description: "Who's actually using this, meets, attendance, outcomes.",
    icon: "activity",
    anyOf: ["audit.view"],
    who: "the council",
  },
  {
    key: "audit",
    href: "/admin/audit",
    label: "Audit log",
    description: "Every sensitive change: who, what, before and after.",
    icon: "scroll",
    anyOf: ["audit.view"],
    who: "the council",
  },
  {
    key: "tiers",
    href: "/admin/tier-overrides",
    label: "Tier overrides",
    description: "Lateral entries, year gaps, acting council.",
    icon: "layers",
    anyOf: ["tier.override"],
    who: "tech admins",
  },
  {
    key: "tech-admins",
    href: "/admin/tech-admins",
    label: "Tech admins",
    description: "Hand the keys over. At least one must remain.",
    icon: "badge",
    anyOf: ["techadmin.manage"],
    who: "tech admins",
  },
  {
    key: "imports",
    href: "/admin/imports",
    label: "Imports",
    description: "Members, past attendance and ongoing projects.",
    icon: "upload",
    anyOf: ["data.import"],
    who: "tech admins",
  },
  {
    key: "settings",
    href: "/admin/settings",
    label: "Settings",
    description: "Rollover date, attendance rules, meet types, topics, email.",
    icon: "settings",
    anyOf: ["settings.manage"],
    who: "tech admins",
  },
  {
    key: "handover",
    href: "/admin/handover",
    label: "Handover",
    description: "The yearly checklist for passing on the tech admin role.",
    icon: "handshake",
    anyOf: ["techadmin.manage"],
    who: "tech admins",
  },
];

export function sectionFor(key: string): AdminSection {
  const s = ADMIN_SECTIONS.find((x) => x.key === key);
  if (!s) throw new Error(`Unknown admin section ${key}`);
  return s;
}
