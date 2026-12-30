import type { KnownCapability, MemberTier, Poll, Resource, Task } from "@/types";

/*
 * Permission engine for AIMS ERP — two-axis model.
 *
 * Axis 1 — **Tier**: structural position (member → co_head → upper_council → admin).
 *   Checked with `isAtLeast()`.
 *
 * Axis 2 — **Capabilities**: composable, time-bound permissions stored in the
 *   `member_capabilities` table. Checked with `hasCapability()`.
 *
 * `upper_council` and `admin` implicitly hold every capability.
 * `alumni` have read-only access unless explicitly granted a capability.
 *
 * All checks in this module are deterministic, side-effect-free functions.
 * Server actions must call the server-side equivalents in `lib/auth/session.ts`
 * that query the database for capabilities and construct the `AuthContext`.
 */

// ── Tier hierarchy (higher number = more privilege) ──────────────────────────

const TIER_RANK: Record<string, number> = {
  alumni: 0,
  junior: 1,
  member: 1,
  attendance_manager: 1,
  senior: 2,
  co_head: 2,
  upper_council: 3,
  admin: 4,
};

// ── AuthContext: the minimal bag of identity a permission check needs ─────────

export interface AuthContext {
  memberId: string;
  tier: MemberTier;
  /** Active, non-expired, non-revoked capability keys (e.g. "attendance_keeper", "team_lead:ml_team"). */
  capabilities: string[];
}

// ── Core tier & capability checks ────────────────────────────────────────────

/** True when the member's tier is at or above `minTier`. */
export function isAtLeast(ctx: AuthContext, minTier: MemberTier | string): boolean {
  const currentRank = TIER_RANK[ctx.tier] ?? 1;
  const targetRank = TIER_RANK[minTier] ?? 1;
  return currentRank >= targetRank;
}

/** True when the member holds a specific capability (or has tier that grants all). */
export function hasCapability(ctx: AuthContext, cap: string, scope?: string): boolean {
  if (isAtLeast(ctx, "upper_council")) return true;
  const scoped = scope ? `${cap}:${scope}` : null;
  return ctx.capabilities.some(
    (c) => c === cap || (scoped != null && c === scoped),
  );
}

// ── Backward-compatible helpers (used during migration) ──────────────────────

/**
 * True for co_head+ tiers — the rough equivalent of the old `isLead()`.
 *
 * @deprecated Prefer `isAtLeast(ctx, "co_head")`. This wrapper exists so
 * feature components that still pass a raw tier string keep compiling.
 */
export function isLead(tierOrCtx: MemberTier | AuthContext | string): boolean {
  if (typeof tierOrCtx === "string") {
    const rank = TIER_RANK[tierOrCtx] ?? 1;
    return rank >= TIER_RANK["co_head"];
  }
  return isAtLeast(tierOrCtx, "co_head");
}

// ── Build a lightweight AuthContext from the demo store layer ─────────────────

export function buildAuthContext(
  tier: MemberTier,
  memberId: string,
  capabilities: string[] = [],
): AuthContext {
  return { memberId, tier, capabilities };
}

// ── Business permission functions ────────────────────────────────────────────

export const can = {
  // ── Attendance ──
  manageAttendance:   (ctx: AuthContext) => isAtLeast(ctx, "co_head") || hasCapability(ctx, "attendance_keeper"),
  viewAnyAttendance:  (ctx: AuthContext) => isAtLeast(ctx, "co_head") || hasCapability(ctx, "attendance_keeper"),

  // ── Resources & Docs ──
  reviewResources:    (ctx: AuthContext) => isAtLeast(ctx, "co_head") || hasCapability(ctx, "resource_curator"),
  assignResources:    (ctx: AuthContext) => isAtLeast(ctx, "co_head") || hasCapability(ctx, "resource_curator"),
  manageDocs:         (ctx: AuthContext) => hasCapability(ctx, "docs_manager"),

  // ── Polls ──
  createPolls:        (ctx: AuthContext) => isAtLeast(ctx, "co_head") || hasCapability(ctx, "poll_manager"),
  closePolls:         (ctx: AuthContext) => isAtLeast(ctx, "co_head") || hasCapability(ctx, "poll_manager"),
  managePolls:        (ctx: AuthContext) => isAtLeast(ctx, "co_head") || hasCapability(ctx, "poll_manager"),

  // ── Tasks ──
  createTasks:        (ctx: AuthContext) => isAtLeast(ctx, "co_head") || hasCapability(ctx, "task_manager"),
  viewAllTasks:       (ctx: AuthContext) => isAtLeast(ctx, "co_head"),

  // ── Progress ──
  viewAnyProgress:    (ctx: AuthContext) => isAtLeast(ctx, "co_head"),
  manageProgress:     (ctx: AuthContext) => isAtLeast(ctx, "co_head"),

  // ── Admin ──
  manageMembers:      (ctx: AuthContext) => isAtLeast(ctx, "admin"),
  accessAdmin:        (ctx: AuthContext) => isAtLeast(ctx, "co_head") || ctx.capabilities.length > 0,
  viewAuditLogs:      (ctx: AuthContext) => isAtLeast(ctx, "admin"),

  // ── Content ──
  publishAnnouncements: (ctx: AuthContext) => isAtLeast(ctx, "co_head") || hasCapability(ctx, "content_publisher"),
};

// ── Legacy adapter functions ─────────────────────────────────────────────────
// These accept a raw `MemberTier` string (the old `UserRole`) so that existing
// feature components keep working. They build a minimal AuthContext internally.
// Feature components should migrate to `can.*` over time.

function _ctx(tierOrRole: MemberTier | string): AuthContext {
  if (tierOrRole === "attendance_manager") {
    return { memberId: "", tier: "member", capabilities: ["attendance_keeper"] };
  }
  const tier = (
    tierOrRole === "senior"
      ? "co_head"
      : tierOrRole === "junior"
        ? "member"
        : tierOrRole
  ) as MemberTier;
  return { memberId: "", tier: tier || "member", capabilities: [] };
}

export function canAccessAdministration(tier: MemberTier | string): boolean   { return can.accessAdmin(_ctx(tier)); }
export function canManageAttendance(tier: MemberTier | string): boolean       { return can.manageAttendance(_ctx(tier)); }
export function canManageProgress(tier: MemberTier | string): boolean         { return can.manageProgress(_ctx(tier)); }
export function canManagePolls(tier: MemberTier | string): boolean            { return can.managePolls(_ctx(tier)); }
export function canAssignResources(tier: MemberTier | string): boolean        { return can.assignResources(_ctx(tier)); }
export function canReviewResources(tier: MemberTier | string): boolean        { return can.reviewResources(_ctx(tier)); }
export function canCreateTasks(tier: MemberTier | string): boolean            { return can.createTasks(_ctx(tier)); }
export function canViewAllTasks(tier: MemberTier | string): boolean           { return can.viewAllTasks(_ctx(tier)); }
export function canManageMembers(tier: MemberTier | string): boolean          { return can.manageMembers(_ctx(tier)); }

// ── Object-level checks (unchanged signatures) ──────────────────────────────

export function canEditMemberProfile(currentMemberId: string, targetMemberId: string): boolean {
  return currentMemberId === targetMemberId;
}

export function canViewIndividualProgress(
  tier: MemberTier | string,
  currentMemberId: string,
  targetMemberId: string,
): boolean {
  if (currentMemberId === targetMemberId) return true;
  return isLead(tier);
}

export function canViewIndividualAttendance(
  tier: MemberTier | string,
  currentMemberId: string,
  targetMemberId: string,
): boolean {
  if (currentMemberId === targetMemberId) return true;
  const ctx = _ctx(tier);
  return isLead(ctx) || hasCapability(ctx, "attendance_keeper");
}

/** Pending suggestions are visible to their submitter and to reviewers. */
export function canSeeResource(tier: MemberTier, currentMemberId: string, resource: Resource): boolean {
  return (
    resource.reviewStatus === "published" ||
    canReviewResources(tier) ||
    resource.submittedBy === currentMemberId
  );
}

export function canViewTask(tier: MemberTier, currentMemberId: string, task: Task): boolean {
  return canViewAllTasks(tier) || task.assigneeId === currentMemberId || task.createdBy === currentMemberId;
}

/** Creators and leads can edit a task's details or close it. */
export function canEditTask(tier: MemberTier, currentMemberId: string, task: Task): boolean {
  return isLead(tier) || task.createdBy === currentMemberId;
}

export function canUpdateTaskStatus(tier: MemberTier, currentMemberId: string, task: Task): boolean {
  return task.assigneeId === currentMemberId || canEditTask(tier, currentMemberId, task);
}

export function canVote(poll: Poll, hasVoted: boolean): boolean {
  return poll.status === "open" && !hasVoted;
}

/** Applies the poll's simplified results-visibility setting. Poll managers always see counts. */
export function canSeePollResults(
  poll: Poll,
  { hasVoted, isManager }: { hasVoted: boolean; isManager: boolean },
): boolean {
  if (isManager || poll.status === "closed") return true;
  if (poll.resultsVisibility === "always") return true;
  if (poll.resultsVisibility === "after_vote") return hasVoted;
  return false;
}

// ── Predefined capabilities registry ─────────────────────────────────────────

export const KNOWN_CAPABILITIES: { key: KnownCapability; label: string; description: string }[] = [
  { key: "attendance_keeper",   label: "Attendance keeper",   description: "Create sessions and mark attendance" },
  { key: "docs_manager",        label: "Docs manager",        description: "Manage society documents and resources section" },
  { key: "resource_curator",    label: "Resource curator",    description: "Review, publish, and assign resources" },
  { key: "poll_manager",        label: "Poll manager",        description: "Create, manage, and close polls" },
  { key: "task_manager",        label: "Task manager",        description: "Create and assign tasks" },
  { key: "event_organizer",     label: "Event organizer",     description: "Manage event listings and RSVPs" },
  { key: "team_lead",           label: "Team lead",           description: "Scoped leadership for a sub-team" },
  { key: "content_publisher",   label: "Content publisher",   description: "Publish announcements" },
];
