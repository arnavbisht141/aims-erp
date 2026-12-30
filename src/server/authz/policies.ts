import { can, type Viewer } from "./access";

/**
 * Object-level policies (docs/03-rbac.md §6): pure functions over (viewer, record). Callers load
 * the minimal fields each one needs. Tier checks never appear in features; they live here or in can().
 */

export const canEditProfile = (v: Viewer, member: { id: string }) =>
  v.memberId === member.id || v.isTechAdmin;

export type ProjectTeamView = { leadIds: readonly string[]; teamIds: readonly string[] };

export const canManageProject = (v: Viewer, p: ProjectTeamView) =>
  p.leadIds.includes(v.memberId) || can(v, "project.manage_any");

export const canDecideJoinRequest = canManageProject;

export const canPostProjectUpdate = (v: Viewer, p: ProjectTeamView) =>
  p.teamIds.includes(v.memberId) || can(v, "project.manage_any");

export const canEditTask = (v: Viewer, t: { createdBy: string | null }) =>
  t.createdBy === v.memberId || can(v, "task.manage_any");

export const canUpdateTaskStatus = (v: Viewer, t: { createdBy: string | null; assigneeId: string }) =>
  t.assigneeId === v.memberId || canEditTask(v, t);

export const canViewTask = (v: Viewer, t: { createdBy: string | null; assigneeId: string }) =>
  t.assigneeId === v.memberId || t.createdBy === v.memberId || can(v, "task.view_all");

export const canClosePoll = (v: Viewer, p: { createdBy: string | null }) =>
  p.createdBy === v.memberId || can(v, "poll.manage_any");

export const canEditOpportunity = (v: Viewer, o: { postedBy: string | null }) =>
  o.postedBy === v.memberId || can(v, "opportunity.moderate");

export const canEditCollabPost = (v: Viewer, post: { authorId: string }) =>
  post.authorId === v.memberId || can(v, "project.manage_any");

export const canEditResource = (v: Viewer, r: { submittedBy: string | null; reviewStatus: string }) =>
  (r.submittedBy === v.memberId && r.reviewStatus === "pending_review") || can(v, "resource.review");

/** Own record, absent, within the window (default 7 days after the meet [Open C11]). */
export function canSubmitExcuse(
  v: Viewer,
  rec: { memberId: string; status: string; excuseStatus: string },
  meet: { endsAt: Date },
  now: Date,
  windowDays: number,
): boolean {
  if (!can(v, "attendance.excuse_submit")) return false;
  if (rec.memberId !== v.memberId || rec.status !== "absent") return false;
  if (rec.excuseStatus === "accepted") return false;
  return now.getTime() <= meet.endsAt.getTime() + windowDays * 86_400_000;
}

export const canEditMeet = (v: Viewer, m: { createdBy: string | null }) =>
  m.createdBy === v.memberId || can(v, "meet.manage_any");

export const canWriteMinutes = (v: Viewer, m: { createdBy: string | null }) =>
  can(v, "minutes.write") || m.createdBy === v.memberId;

export const canEditContentItem = (v: Viewer, item: { ownerId: string | null }) =>
  item.ownerId === v.memberId || can(v, "content.manage");

export const canDeleteComment = (v: Viewer, c: { authorId: string | null }) =>
  c.authorId === v.memberId || can(v, "comment.moderate");

export const canEditComment = (v: Viewer, c: { authorId: string | null }) => c.authorId === v.memberId;
