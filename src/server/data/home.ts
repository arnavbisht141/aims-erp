import "server-only";
import type { Viewer } from "@/server/authz/access";
import { can } from "@/server/authz/access";
import { BADGE_CATALOG_DATA } from "@/server/services/badge-catalog";
import { getAdminHomeCounts } from "./admin";
import { getHomeAnnouncements } from "./announcements";
import { getCollabMatchesForHome } from "./collab";
import { getMyLearningSummary } from "./learning";
import { getAttendanceAdminQueue, getExcuseNudges, getUpNextMeet } from "./meets";
import { getUncelebratedBadges } from "./notifications";
import { getNewOpportunities, getSavedClosingSoon } from "./opportunities";
import { getPollsAwaitingVote } from "./polls";
import { getProjectHomeItems, getRecentShippedProjects } from "./projects";
import { getResourceReviewCount } from "./resources";
import { getSettings } from "./settings";
import { getMyOpenTasks } from "./tasks";

/**
 * Home (docs/08 §6): a personal feed, not a dashboard. Each module owns a small viewer-scoped helper;
 * this file only composes them, so privacy rules stay in the module that owns the data.
 */

export type NeedsYouItem =
  | { kind: "vote"; key: string; id: string; title: string; due: Date | null }
  | { kind: "excuse"; key: string; meetId: string; title: string; due: Date }
  | {
      kind: "join_request";
      key: string;
      projectSlug: string;
      projectTitle: string;
      memberName: string;
      due: null;
    }
  | { kind: "task"; key: string; id: string; title: string; status: "todo" | "in_progress"; due: Date | null }
  | { kind: "deadline"; key: string; id: string; title: string; organisation: string; due: Date };

export type SocietyQueueItem = { key: string; label: string; count: number; href: string };

const DAY = 86_400_000;
const BADGE_CATEGORY = new Map<string, string>(BADGE_CATALOG_DATA.map((b) => [b.key, b.category]));
/** Ties (or no due date) fall back to how much the item blocks other people. */
const KIND_ORDER: Record<NeedsYouItem["kind"], number> = {
  join_request: 0,
  excuse: 1,
  vote: 2,
  deadline: 3,
  task: 4,
};

export function sortNeedsYou(items: NeedsYouItem[]): NeedsYouItem[] {
  return [...items].sort((a, b) => {
    const ad = a.due?.getTime() ?? Number.POSITIVE_INFINITY;
    const bd = b.due?.getTime() ?? Number.POSITIVE_INFINITY;
    if (ad !== bd) return ad - bd;
    return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
  });
}

/** A task's due date is a plain IST calendar date; treat it as due at the end of that day. */
function endOfIstDay(date: string): Date {
  return new Date(`${date}T23:59:59+05:30`);
}

export async function getHomeFeed(viewer: Viewer, now: Date) {
  const [
    settings,
    upNext,
    excuses,
    attendanceQueue,
    projectItems,
    shipped,
    collab,
    closingSoon,
    newOpportunities,
    learning,
    resourceReviews,
    polls,
    tasks,
    announcements,
    adminCounts,
    badges,
  ] = await Promise.all([
    getSettings(),
    getUpNextMeet(viewer, now),
    getExcuseNudges(viewer, now),
    getAttendanceAdminQueue(viewer, now),
    getProjectHomeItems(viewer),
    getRecentShippedProjects(viewer, 3),
    getCollabMatchesForHome(viewer, 3),
    getSavedClosingSoon(viewer),
    getNewOpportunities(viewer, 3),
    getMyLearningSummary(viewer),
    getResourceReviewCount(viewer),
    getPollsAwaitingVote(viewer),
    getMyOpenTasks(viewer, 5),
    getHomeAnnouncements(viewer, 4),
    getAdminHomeCounts(viewer),
    getUncelebratedBadges(viewer),
  ]);

  const weekAhead = now.getTime() + 7 * DAY;
  const needsYou = sortNeedsYou([
    ...projectItems.joinRequestsToDecide.map((r): NeedsYouItem => ({
      kind: "join_request",
      key: `join:${r.id}`,
      projectSlug: r.projectSlug,
      projectTitle: r.projectTitle,
      memberName: r.memberName,
      due: null,
    })),
    ...excuses.map((e): NeedsYouItem => ({
      kind: "excuse",
      key: `excuse:${e.recordId}`,
      meetId: e.meetId,
      title: e.meetTitle,
      due: new Date(e.endsAt.getTime() + settings.excuseWindowDays * DAY),
    })),
    ...polls.map((p): NeedsYouItem => ({
      kind: "vote",
      key: `vote:${p.id}`,
      id: p.id,
      title: p.question,
      due: p.closesAt,
    })),
    ...closingSoon.map((o): NeedsYouItem => ({
      kind: "deadline",
      key: `deadline:${o.id}`,
      id: o.id,
      title: o.title,
      organisation: o.organisation,
      due: o.deadline,
    })),
    // Only tasks that are actually pressing: due within a week (or overdue). The rest live in /tasks.
    ...tasks
      .filter((t) => t.dueDate && endOfIstDay(t.dueDate).getTime() <= weekAhead)
      .map((t): NeedsYouItem => ({
        kind: "task",
        key: `task:${t.id}`,
        id: t.id,
        title: t.title,
        status: t.status,
        due: t.dueDate ? endOfIstDay(t.dueDate) : null,
      })),
  ]);

  const society: SocietyQueueItem[] = [
    {
      key: "access",
      label: "Access requests",
      count: adminCounts?.accessRequests ?? 0,
      href: "/admin/access-requests",
    },
    {
      key: "proposals",
      label: "Project proposals",
      count: projectItems.pendingProposals ?? 0,
      href: "/projects?tab=proposals",
    },
    {
      key: "excuses",
      label: "Excuses to review",
      count: attendanceQueue?.pendingExcuses ?? 0,
      href: "/meets/excuses",
    },
    {
      key: "finalize",
      label: "Meets to finalise",
      count: attendanceQueue?.meetsToFinalize ?? 0,
      href: "/meets?tab=past",
    },
    {
      key: "resources",
      label: "Resource suggestions",
      count: resourceReviews ?? 0,
      href: "/resources?status=pending",
    },
  ].filter((i) => i.count > 0);

  return {
    upNext,
    needsYou,
    forYou: {
      collab,
      openRoles: projectItems.openRolesForYou.slice(0, 3),
      newOpportunities,
      learning: learning.total > 0 ? learning : null,
    },
    announcements,
    shipped,
    badges: badges.map((b) => ({ ...b, category: BADGE_CATEGORY.get(b.key) ?? "special" })),
    /** Shown only to people who run something, and only when there is something to do. */
    society,
    canSeeSociety:
      adminCounts !== null ||
      attendanceQueue !== null ||
      projectItems.pendingProposals !== null ||
      resourceReviews !== null,
    canPostAnnouncement: can(viewer, "announcement.post"),
  };
}

export type HomeFeed = Awaited<ReturnType<typeof getHomeFeed>>;
