"""Authorisation rules, following docs/03-requirements-and-permissions.md.

Every route checks these on the server. The frontend has matching helpers, but those only
decide what to *show*; nothing here trusts them.
"""

from app.models import (
    Member,
    MembershipStatus,
    Poll,
    PollStatus,
    PollVisibility,
    Resource,
    ReviewStatus,
    Task,
    UserRole,
)

LEAD_ROLES = {UserRole.senior, UserRole.admin}
ATTENDANCE_ROLES = LEAD_ROLES | {UserRole.attendance_manager}


def is_lead(role: UserRole) -> bool:
    """Senior (authorised lead) or administrator."""
    return role in LEAD_ROLES


def can_manage_attendance(role: UserRole) -> bool:
    return role in ATTENDANCE_ROLES


def can_access_administration(role: UserRole) -> bool:
    return role in ATTENDANCE_ROLES


# Leads only: junior progress, polls, resource review/assignment, creating tasks.
can_manage_progress = can_manage_polls = can_review_resources = can_assign_resources = can_create_tasks = is_lead
can_view_all_tasks = is_lead


def can_manage_members(role: UserRole) -> bool:
    return role == UserRole.admin


def can_sign_in(member: Member) -> bool:
    """Active members and alumni can sign in; inactive accounts cannot."""
    return member.membership_status in (MembershipStatus.active, MembershipStatus.alumni)


def can_edit_profile(viewer: Member, target_id: str) -> bool:
    return viewer.id == target_id or viewer.role == UserRole.admin


def can_see_resource(viewer: Member, resource: Resource) -> bool:
    return (
        resource.review_status == ReviewStatus.published or is_lead(viewer.role) or resource.submitted_by == viewer.id
    )


def can_see_task(viewer: Member, task: Task) -> bool:
    return can_view_all_tasks(viewer.role) or viewer.id in (task.assignee_id, task.created_by)


def can_edit_task(viewer: Member, task: Task) -> bool:
    """Creators and leads can edit details or close a task."""
    return is_lead(viewer.role) or task.created_by == viewer.id


def can_update_task_status(viewer: Member, task: Task) -> bool:
    return task.assignee_id == viewer.id or can_edit_task(viewer, task)


def can_see_poll_results(poll: Poll, *, has_voted: bool, is_manager: bool) -> bool:
    if is_manager or poll.status == PollStatus.closed:
        return True
    if poll.results_visibility == PollVisibility.always:
        return True
    if poll.results_visibility == PollVisibility.after_vote:
        return has_voted
    return False
