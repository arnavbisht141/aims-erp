from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update

from app import models as m
from app.db import get_sessionmaker

from .conftest import EMAILS, SEED_PASSWORD


async def test_login_sets_httponly_session_cookie(anon):
    res = await anon.post("/auth/login", json={"email": EMAILS["m06"], "password": SEED_PASSWORD})
    assert res.status_code == 200
    body = res.json()
    assert body["id"] == "m06" and body["role"] == "junior" and body["email"] == EMAILS["m06"]
    assert "passwordHash" not in body and "password_hash" not in body
    cookie = res.headers["set-cookie"].lower()
    assert "aims_session_token=" in cookie and "httponly" in cookie and "samesite=lax" in cookie


async def test_session_token_is_stored_hashed_not_raw(anon):
    res = await anon.post("/auth/login", json={"email": EMAILS["m06"], "password": SEED_PASSWORD})
    token = res.cookies["aims_session_token"]
    async with get_sessionmaker()() as db:
        stored = (await db.execute(select(m.AuthSession.token_hash))).scalars().all()
    assert stored and token not in stored and all(len(h) == 64 for h in stored)


async def test_wrong_password_and_unknown_account_look_identical(anon):
    wrong = await anon.post("/auth/login", json={"email": EMAILS["m06"], "password": "nope"})
    unknown = await anon.post("/auth/login", json={"email": "nobody@aims.example", "password": "nope"})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()
    assert wrong.json()["error"]["code"] == "invalid_credentials"
    assert "set-cookie" not in wrong.headers


async def test_no_hardcoded_default_password(anon):
    # The prototype accepted "aims2026" for every account. The API must not.
    res = await anon.post("/auth/login", json={"email": EMAILS["m02"], "password": "aims2026"})
    assert res.status_code == 401


async def test_username_shortcut_works_outside_production(anon):
    res = await anon.post("/auth/login", json={"email": "arjun.nair", "password": SEED_PASSWORD})
    assert res.status_code == 200


async def test_repeated_failures_are_rate_limited(anon):
    for _ in range(5):
        assert (await anon.post("/auth/login", json={"email": EMAILS["m06"], "password": "x"})).status_code == 401
    blocked = await anon.post("/auth/login", json={"email": EMAILS["m06"], "password": SEED_PASSWORD})
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "too_many_attempts"


async def test_me_requires_a_session(anon, login):
    assert (await anon.get("/auth/me")).status_code == 401
    client = await login("m02")
    res = await client.get("/auth/me")
    assert res.status_code == 200 and res.json()["id"] == "m02"


async def test_logout_ends_the_session(login):
    client = await login("m06")
    assert (await client.get("/workspace")).status_code == 200
    assert (await client.post("/auth/logout")).status_code == 204
    client.cookies.clear()  # the browser would have dropped the cookie too...
    assert (await client.get("/workspace")).status_code == 401


async def test_logged_out_token_is_dead_server_side(login):
    client = await login("m06")
    stolen = dict(client.cookies)
    await client.post("/auth/logout")
    client.cookies.clear()
    for k, v in stolen.items():
        client.cookies.set(k, v)
    assert (await client.get("/workspace")).status_code == 401  # ...and a copied cookie no longer works


async def test_expired_session_is_rejected(login):
    client = await login("m06")
    async with get_sessionmaker()() as db:
        await db.execute(update(m.AuthSession).values(expires_at=datetime.now(UTC) - timedelta(days=1)))
        await db.commit()
    assert (await client.get("/workspace")).status_code == 401


async def test_inactive_members_cannot_sign_in(anon):
    async with get_sessionmaker()() as db:
        await db.execute(update(m.Member).where(m.Member.id == "m06").values(membership_status="inactive"))
        await db.commit()
    res = await anon.post("/auth/login", json={"email": EMAILS["m06"], "password": SEED_PASSWORD})
    assert res.status_code == 403


async def test_alumni_can_sign_in(anon):
    # m10 is seeded as alumni and uses the member experience.
    res = await anon.post("/auth/login", json={"email": "nikhil.rawat@aims.example", "password": SEED_PASSWORD})
    assert res.status_code == 200


async def test_demo_login_offers_accounts_and_signs_in(anon):
    config = (await anon.get("/auth/config")).json()
    assert config["demoLogin"] is True and {a["id"] for a in config["demoAccounts"]} >= {"m01", "m06"}
    res = await anon.post("/auth/demo-login", json={"memberId": "m06"})
    assert res.status_code == 200
    assert (await anon.get("/auth/me")).json()["id"] == "m06"


async def test_demo_login_refuses_non_demo_accounts(anon):
    assert (await anon.post("/auth/demo-login", json={"memberId": "m10"})).status_code == 404


async def test_demo_login_is_off_unless_enabled(anon, monkeypatch):
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "enable_demo_login", False)
    assert (await anon.get("/auth/config")).json() == {"demoLogin": False, "demoAccounts": []}
    assert (await anon.post("/auth/demo-login", json={"memberId": "m06"})).status_code == 404


async def test_state_changing_requests_from_foreign_origins_are_refused(login):
    client = await login("m06")
    res = await client.post(
        "/comments",
        json={"parentType": "poll", "parentId": "pl1", "text": "hi"},
        headers={"Origin": "https://evil.example"},
    )
    assert res.status_code == 403 and res.json()["error"]["code"] == "bad_origin"
    ok = await client.post(
        "/comments",
        json={"parentType": "poll", "parentId": "pl1", "text": "hi"},
        headers={"Origin": "http://localhost:3000"},
    )
    assert ok.status_code == 201


async def test_origin_patterns_allow_preview_deployments(login, monkeypatch):
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "allowed_origin_regex", r"^https://aims-erp(-[a-z0-9-]+)*\.vercel\.app$")
    client = await login("m06")
    body = {"parentType": "poll", "parentId": "pl1", "text": "hi"}
    ok = await client.post("/comments", json=body, headers={"Origin": "https://aims-erp-git-feature-x.vercel.app"})
    assert ok.status_code == 201
    evil = await client.post("/comments", json=body, headers={"Origin": "https://aims-erp.vercel.app.evil.example"})
    assert evil.status_code == 403
