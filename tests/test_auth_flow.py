"""Регистрация, вход, блокировка, refresh, logout (T1.2)."""

from datetime import timedelta

import pytest
import time_machine

from tests.conftest import PASSWORD

API = "/api/v1/auth"


def reg_payload(email="new@example.com", password=PASSWORD):
    return {"first_name": "Ivan", "last_name": "Petrov", "email": email, "password": password}


async def test_register_creates_user_without_leaking_password(client):
    r = await client.post(f"{API}/register", json=reg_payload())
    assert r.status_code == 201, r.text
    assert "password" not in r.json()
    assert r.json()["email"] == "new@example.com"


async def test_register_duplicate_email_rejected_case_insensitively(client):
    await client.post(f"{API}/register", json=reg_payload("dup@example.com"))
    r = await client.post(f"{API}/register", json=reg_payload("DUP@example.com"))
    assert r.status_code in (400, 409)


@pytest.mark.parametrize(
    "bad", ["short1!", "nouppercase1!", "NOLOWERCASE1!", "NoDigits!!", "NoSpecial11"]
)
async def test_register_rejects_weak_passwords(client, bad):
    r = await client.post(f"{API}/register", json=reg_payload(password=bad))
    assert r.status_code == 422


async def test_register_rejects_disposable_domain(client):
    r = await client.post(f"{API}/register", json=reg_payload("x@mailinator.com"))
    assert r.status_code == 422


async def test_login_sets_httponly_cookies(client, make_user):
    u = await make_user()
    r = await client.post(f"{API}/login", json={"email": u.email, "password": PASSWORD})
    assert r.status_code == 200
    cookies = r.headers.get_list("set-cookie")
    assert any(c.startswith("access_token=") and "HttpOnly" in c for c in cookies)
    assert any(c.startswith("refresh_token=") and "HttpOnly" in c for c in cookies)


async def test_login_wrong_password_and_unknown_user_look_the_same(client, make_user):
    u = await make_user()
    wrong = await client.post(f"{API}/login", json={"email": u.email, "password": "Wrong1!pass"})
    unknown = await client.post(
        f"{API}/login", json={"email": "ghost@example.com", "password": PASSWORD}
    )
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()


async def test_login_is_case_insensitive_on_email(client, make_user):
    u = await make_user(email="mixed@example.com")
    r = await client.post(f"{API}/login", json={"email": "MIXED@Example.com", "password": PASSWORD})
    assert r.status_code == 200, u.email


async def test_inactive_user_cannot_login(client, make_user):
    u = await make_user(is_active=False)
    r = await client.post(f"{API}/login", json={"email": u.email, "password": PASSWORD})
    assert r.status_code == 401


async def test_lockout_after_max_attempts_then_unlocks_with_time(client, make_user):
    from app.core.configs import settings

    u = await make_user()
    bad = {"email": u.email, "password": "Wrong1!pass"}
    for _ in range(settings.auth.max_failed_attempts):
        r = await client.post(f"{API}/login", json=bad)
        assert r.status_code == 401
    # даже верный пароль не пускает, пока аккаунт заблокирован
    locked = await client.post(f"{API}/login", json={"email": u.email, "password": PASSWORD})
    assert locked.status_code == 401
    assert "locked" in locked.json()["detail"].lower()

    from datetime import datetime, timezone

    later = datetime.now(timezone.utc) + timedelta(minutes=settings.auth.lock_duration_minutes + 1)
    with time_machine.travel(later, tick=True):
        ok = await client.post(f"{API}/login", json={"email": u.email, "password": PASSWORD})
    assert ok.status_code == 200, ok.text


async def test_successful_login_resets_failed_attempts(client, make_user):
    u = await make_user()
    for _ in range(2):
        await client.post(f"{API}/login", json={"email": u.email, "password": "Wrong1!pass"})
    ok = await client.post(f"{API}/login", json={"email": u.email, "password": PASSWORD})
    assert ok.status_code == 200
    for _ in range(2):
        await client.post(f"{API}/login", json={"email": u.email, "password": "Wrong1!pass"})
    ok2 = await client.post(f"{API}/login", json={"email": u.email, "password": PASSWORD})
    assert ok2.status_code == 200


async def test_me_requires_auth_and_returns_profile(client, user_client):
    assert (await client.get(f"{API}/me")).status_code == 401
    r = await user_client.get(f"{API}/me")
    assert r.status_code == 200
    assert r.json()["email"] == user_client.user.email
    assert "password" not in r.json()


async def test_refresh_issues_new_access_token(user_client):
    r = await user_client.post(f"{API}/refresh")
    assert r.status_code == 200
    assert (await user_client.get(f"{API}/me")).status_code == 200


async def test_refresh_without_cookie_is_400(client):
    assert (await client.post(f"{API}/refresh")).status_code == 400


async def test_refresh_rejects_garbage_token(client):
    client.cookies.set("refresh_token", "not-a-jwt")
    assert (await client.post(f"{API}/refresh")).status_code == 401


async def test_access_token_cannot_be_used_as_refresh_token(user_client):
    access = user_client.cookies.get("access_token")
    user_client.cookies.set("refresh_token", access)
    assert (await user_client.post(f"{API}/refresh")).status_code == 401


async def test_logout_clears_cookies(user_client):
    r = await user_client.post(f"{API}/logout")
    assert r.status_code == 200
    user_client.cookies.clear()
    assert (await user_client.get(f"{API}/me")).status_code == 401


async def test_bearer_header_works_like_cookie(client, make_user):
    u = await make_user()
    login = await client.post(f"{API}/login", json={"email": u.email, "password": PASSWORD})
    token = login.cookies["access_token"]
    client.cookies.clear()
    r = await client.get(f"{API}/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200


async def test_token_version_bump_revokes_tokens(user_client, session):
    from sqlalchemy import update

    from app.db.models.auth import User

    await session.execute(
        update(User).where(User.id == user_client.user.id).values(token_version=5)
    )
    await session.commit()
    assert (await user_client.get(f"{API}/me")).status_code == 401
    assert (await user_client.post(f"{API}/refresh")).status_code == 401


@pytest.mark.xfail(
    strict=True,
    reason="SEC-23: токены выпускаются с naive datetime.now(); чинится в T1.4(A)",
)
async def test_expired_access_token_rejected(client, make_user):
    from datetime import timedelta

    from app.core.auth import security

    u = await make_user()
    token = security.create_access_token({"sub": str(u.id), "tv": 0}, timedelta(seconds=-5))
    r = await client.get(f"{API}/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 401


async def test_token_signed_with_other_secret_rejected(client, make_user):
    from jose import jwt

    u = await make_user()
    from datetime import datetime, timedelta

    forged = jwt.encode(
        {"sub": str(u.id), "tv": 0, "type": "access", "exp": datetime.now() + timedelta(hours=1)},
        "x" * 40,
        algorithm="HS256",
    )
    r = await client.get(f"{API}/me", headers={"Authorization": f"Bearer {forged}"})
    assert r.status_code == 401


async def test_update_me_changes_names(user_client):
    r = await user_client.put(f"{API}/me", json={"first_name": "Renamed"})
    assert r.status_code == 200, r.text
    assert (await user_client.get(f"{API}/me")).json()["first_name"] == "Renamed"
