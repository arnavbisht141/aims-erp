import time
from collections import defaultdict, deque
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Request, Response
from sqlalchemy import delete, select
from sqlalchemy.orm import selectinload

from app import schemas as s
from app.audit import audit
from app.deps import AppSettings, CurrentMember, DbSession
from app.errors import ApiError, forbidden, not_found
from app.models import AuthSession, Member
from app.permissions import can_sign_in
from app.security import hash_password, hash_token, needs_rehash, new_id, new_token, verify_password
from app.snapshot import member_out

router = APIRouter(prefix="/auth", tags=["auth"])

# Seeded people offered as one-click sign-ins when ENABLE_DEMO_LOGIN is on (never in production).
DEMO_ACCOUNTS: dict[str, str] = {
    "m01": "Full governance, invitations and settings",
    "m02": "Workshops, attendance and junior progress",
    "m13": "Session roll-call and attendance management",
    "m06": "Assigned roadmaps and personal progress",
    "m04": "Directory, library resources and polls",
}


class _LoginLimiter:
    """Sliding-window limit per (client, email). In-memory: right for a single instance.

    With several instances, move this to the database or a shared cache.
    """

    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def _trim(self, key: str, window: int) -> deque[float]:
        hits = self._hits[key]
        cutoff = time.monotonic() - window
        while hits and hits[0] < cutoff:
            hits.popleft()
        return hits

    def blocked(self, key: str, *, limit: int, window: int) -> bool:
        return len(self._trim(key, window)) >= limit

    def fail(self, key: str, *, window: int) -> None:
        self._trim(key, window).append(time.monotonic())

    def clear(self, key: str) -> None:
        self._hits.pop(key, None)


limiter = _LoginLimiter()


def _set_cookie(response: Response, token: str, settings: AppSettings) -> None:
    response.set_cookie(
        settings.session_cookie_name,
        token,
        max_age=settings.session_ttl_days * 86400,
        httponly=True,
        secure=settings.secure_cookies,
        samesite="lax",
        path="/",
    )


async def _start_session(db: DbSession, member: Member, response: Response, settings: AppSettings) -> None:
    now = datetime.now(UTC)
    # Keep the table small: drop this person's expired sessions whenever they sign in.
    await db.execute(delete(AuthSession).where(AuthSession.member_id == member.id, AuthSession.expires_at < now))
    token = new_token()
    db.add(
        AuthSession(
            id=new_id("s_"),
            member_id=member.id,
            token_hash=hash_token(token),
            expires_at=now + timedelta(days=settings.session_ttl_days),
        )
    )
    await db.commit()
    _set_cookie(response, token, settings)


def _lookup_email(raw: str, settings: AppSettings) -> str:
    email = raw.strip().lower()
    # Convenience for local demos only: "riya.malhotra" -> "riya.malhotra@aims.example".
    if "@" not in email and settings.environment != "production":
        email = f"{email}@aims.example"
    return email


@router.post("/login", response_model=s.MemberOut, response_model_exclude_none=True)
async def login(body: s.LoginIn, request: Request, response: Response, db: DbSession, settings: AppSettings):
    email = _lookup_email(body.email, settings)
    key = f"{request.client.host if request.client else '-'}|{email}"
    if limiter.blocked(key, limit=settings.login_max_attempts, window=settings.login_window_seconds):
        raise ApiError(429, "too_many_attempts", "Too many sign-in attempts. Try again in a few minutes.")

    member = (
        await db.execute(select(Member).options(selectinload(Member.coding_profiles)).where(Member.email == email))
    ).scalar_one_or_none()
    # Always verify (against a dummy hash when there is no account) so timing does not
    # reveal whether the e-mail exists, and use one message for both failures.
    ok = verify_password(body.password, member.password_hash if member else None)
    if member is None or not ok:
        limiter.fail(key, window=settings.login_window_seconds)
        raise ApiError(401, "invalid_credentials", "Invalid email or password.")
    if not can_sign_in(member):
        raise forbidden("This account is not active. Contact an administrator.")

    limiter.clear(key)
    if member.password_hash and needs_rehash(member.password_hash):
        member.password_hash = hash_password(body.password)
    await _start_session(db, member, response, settings)
    await audit(db, member.id, "login", "member", member.id)
    await db.commit()
    return member_out(member, member)


@router.post("/logout", status_code=204)
async def logout(request: Request, response: Response, db: DbSession, settings: AppSettings) -> Response:
    token = request.cookies.get(settings.session_cookie_name)
    if token:
        await db.execute(delete(AuthSession).where(AuthSession.token_hash == hash_token(token)))
        await db.commit()
    response = Response(status_code=204)
    response.delete_cookie(settings.session_cookie_name, path="/")
    return response


@router.get("/me", response_model=s.MemberOut, response_model_exclude_none=True)
async def me(member: CurrentMember, db: DbSession):
    await db.refresh(member, attribute_names=["coding_profiles"])
    return member_out(member, member)


@router.get("/config", response_model=s.AuthConfigOut)
async def auth_config(db: DbSession, settings: AppSettings):
    """Tells the sign-in page whether to offer one-click demo accounts."""
    if not settings.enable_demo_login:
        return s.AuthConfigOut(demo_login=False, demo_accounts=[])
    rows = (await db.execute(select(Member).where(Member.id.in_(DEMO_ACCOUNTS.keys())))).scalars().all()
    by_id = {m.id: m for m in rows}
    accounts = [
        s.DemoAccountOut(id=i, name=by_id[i].name, role=by_id[i].role, note=DEMO_ACCOUNTS[i])
        for i in DEMO_ACCOUNTS
        if i in by_id
    ]
    return s.AuthConfigOut(demo_login=True, demo_accounts=accounts)


@router.post("/demo-login", response_model=s.MemberOut, response_model_exclude_none=True)
async def demo_login(body: s.DemoLoginIn, response: Response, db: DbSession, settings: AppSettings):
    """Passwordless sign-in as a seeded persona. 404s unless explicitly enabled."""
    if not settings.enable_demo_login or settings.environment == "production":
        raise not_found("Page")
    if body.member_id not in DEMO_ACCOUNTS:
        raise not_found("Demo account")
    member = (
        await db.execute(
            select(Member).options(selectinload(Member.coding_profiles)).where(Member.id == body.member_id)
        )
    ).scalar_one_or_none()
    if member is None or not can_sign_in(member):
        raise not_found("Demo account")
    await _start_session(db, member, response, settings)
    await audit(db, member.id, "demo_login", "member", member.id)
    await db.commit()
    return member_out(member, member)
