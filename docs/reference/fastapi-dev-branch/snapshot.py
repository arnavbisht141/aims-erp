"""Builds the per-person view of the workspace.

This is the privacy boundary. The same query results are filtered differently for each
viewer, and anything the viewer may not see is never put on the wire:

* individual attendance and progress: the person themself and the right staff only
* other people's resource assignments: leads only
* pending resource suggestions: their submitter and leads
* tasks: assignee, creator and leads
* e-mail addresses: the person themself and leads
* invitations: administrators
* poll ballots: pseudonymised, and hidden until the poll's visibility rule allows results
"""

import hashlib
import hmac

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app import models as m
from app import schemas as s
from app.config import get_settings
from app.permissions import (
    can_manage_attendance,
    can_manage_members,
    can_manage_polls,
    can_see_poll_results,
    can_see_resource,
    can_see_task,
    is_lead,
)


def _pseudonym(poll_id: str, member_id: str) -> str:
    settings = get_settings()
    key = (settings.secret_key or settings.database_url).encode()
    digest = hmac.new(key, f"{poll_id}:{member_id}".encode(), hashlib.sha256).hexdigest()
    return f"voter-{digest[:12]}"


def member_out(member: m.Member, viewer: m.Member) -> s.MemberOut:
    show_email = viewer.id == member.id or is_lead(viewer.role)
    return s.MemberOut(
        id=member.id,
        name=member.name,
        email=member.email if show_email else "",
        role=member.role,
        membership_status=member.membership_status,
        year_label=member.academic_year,
        department=member.department,
        bio=member.bio,
        skills=list(member.skills or []),
        interests=list(member.interests or []),
        coding_profiles=[s.CodingProfileOut(label=p.platform, url=p.url) for p in member.coding_profiles],
        avatar_url=member.avatar_url,
    )


def resource_out(r: m.Resource) -> s.ResourceOut:
    return s.ResourceOut.model_validate(r)


def assignment_out(a: m.ResourceAssignment) -> s.AssignmentOut:
    return s.AssignmentOut.model_validate(a)


def task_out(t: m.Task) -> s.TaskOut:
    return s.TaskOut.model_validate(t)


def comment_out(c: m.Comment) -> s.CommentOut:
    return s.CommentOut.model_validate(c)


def poll_out(p: m.Poll) -> s.PollOut:
    return s.PollOut(
        id=p.id,
        question=p.question,
        description=p.description,
        created_by=p.created_by,
        created_at=p.created_at,
        closes_at=p.closes_at,
        status=p.status,
        options=[s.PollOptionOut(id=o.id, label=o.label) for o in p.options],
        results_visibility=p.results_visibility,
        outcome=p.outcome,
    )


def attendance_session_out(x: m.AttendanceSession) -> s.AttendanceSessionOut:
    return s.AttendanceSessionOut(id=x.id, title=x.title, date=x.session_date, group_label=x.group_label)


async def build_workspace(db: AsyncSession, viewer: m.Member) -> s.WorkspaceOut:
    lead = is_lead(viewer.role)
    staff = can_manage_attendance(viewer.role)

    members = (
        (await db.execute(select(m.Member).options(selectinload(m.Member.coding_profiles)).order_by(m.Member.name)))
        .scalars()
        .all()
    )
    resources = [
        r
        for r in (await db.execute(select(m.Resource).order_by(m.Resource.created_at.desc()))).scalars()
        if can_see_resource(viewer, r)
    ]
    visible_resource_ids = {r.id for r in resources}

    assignments = [
        a
        for a in (await db.execute(select(m.ResourceAssignment).order_by(m.ResourceAssignment.assigned_at))).scalars()
        if (lead or a.member_id == viewer.id) and a.resource_id in visible_resource_ids
    ]

    all_sessions = (
        (await db.execute(select(m.AttendanceSession).order_by(m.AttendanceSession.session_date))).scalars().all()
    )
    all_records = (await db.execute(select(m.AttendanceRecord))).scalars().all()
    records = [r for r in all_records if staff or r.member_id == viewer.id]
    session_ids = {r.session_id for r in records}
    sessions = [x for x in all_sessions if staff or x.id in session_ids]

    progress = [
        p
        for p in (await db.execute(select(m.ProgressItem).order_by(m.ProgressItem.created_at))).scalars()
        if lead or p.member_id == viewer.id
    ]

    polls = (
        (await db.execute(select(m.Poll).options(selectinload(m.Poll.options)).order_by(m.Poll.created_at.desc())))
        .scalars()
        .all()
    )
    all_votes = (await db.execute(select(m.PollVote))).scalars().all()
    votes_by_poll: dict[str, list[m.PollVote]] = {}
    for v in all_votes:
        votes_by_poll.setdefault(v.poll_id, []).append(v)
    is_manager = can_manage_polls(viewer.role)
    votes_out: list[s.VoteOut] = []
    for poll in polls:
        poll_votes = votes_by_poll.get(poll.id, [])
        own = next((v for v in poll_votes if v.member_id == viewer.id), None)
        if can_see_poll_results(poll, has_voted=own is not None, is_manager=is_manager):
            votes_out += [
                s.VoteOut(
                    poll_id=poll.id,
                    member_id=viewer.id if v.member_id == viewer.id else _pseudonym(poll.id, v.member_id),
                    option_id=v.option_id,
                )
                for v in poll_votes
            ]
        elif own is not None:
            votes_out.append(s.VoteOut(poll_id=poll.id, member_id=viewer.id, option_id=own.option_id))

    tasks = [
        t
        for t in (await db.execute(select(m.Task).order_by(m.Task.created_at.desc()))).scalars()
        if can_see_task(viewer, t)
    ]
    visible_task_ids = {t.id for t in tasks}
    poll_ids = {p.id for p in polls}

    def comment_visible(c: m.Comment) -> bool:
        if c.parent_type == m.CommentParentType.resource:
            return c.parent_id in visible_resource_ids
        if c.parent_type == m.CommentParentType.task:
            return c.parent_id in visible_task_ids
        return c.parent_id in poll_ids

    comments = [
        c for c in (await db.execute(select(m.Comment).order_by(m.Comment.created_at))).scalars() if comment_visible(c)
    ]
    announcements = (
        (await db.execute(select(m.Announcement).order_by(m.Announcement.created_at.desc()))).scalars().all()
    )
    invitations = (
        (await db.execute(select(m.Invitation).order_by(m.Invitation.created_at.desc()))).scalars().all()
        if can_manage_members(viewer.role)
        else []
    )

    return s.WorkspaceOut(
        me=viewer.id,
        members=[member_out(x, viewer) for x in members],
        resources=[resource_out(r) for r in resources],
        assignments=[assignment_out(a) for a in assignments],
        attendance_sessions=[attendance_session_out(x) for x in sessions],
        attendance_records=[s.AttendanceRecordOut.model_validate(r) for r in records],
        progress_items=[s.ProgressItemOut.model_validate(p) for p in progress],
        polls=[poll_out(p) for p in polls],
        votes=votes_out,
        tasks=[task_out(t) for t in tasks],
        comments=[comment_out(c) for c in comments],
        announcements=[s.AnnouncementOut.model_validate(a) for a in announcements],
        invitations=[s.InvitationOut.model_validate(i) for i in invitations],
    )
