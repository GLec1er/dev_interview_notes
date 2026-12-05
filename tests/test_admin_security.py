"""Безопасность админки: журнал событий, 2FA, отзыв сессий, проверка Origin, мониторинг."""

from datetime import datetime, timedelta, timezone

import httpx
import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import DBAPIError

from app.core import totp
from app.db.models.auth import AdminAuditLog, Feedback, SecurityEvent
from tests.conftest import PASSWORD, _login

API = "/api/v1"


async def _events(session, event_type: str | None = None) -> list[SecurityEvent]:
    stmt = select(SecurityEvent).order_by(SecurityEvent.created_at)
    if event_type:
        stmt = stmt.where(SecurityEvent.event_type == event_type)
    return list((await session.scalars(stmt)).all())


def _client(app) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")


# ------------------------------------------------------------------ TOTP
def test_totp_roundtrip_and_replay_protection():
    secret = totp.generate_secret()
    step = totp.current_step()
    code = totp.code_at(secret, step)
    assert totp.verify(secret, code) == step
    assert totp.verify(secret, code, last_step=step) is None  # повтор того же кода
    assert totp.verify(secret, "000000" if code != "000000" else "111111") is None
    assert totp.verify(secret, "abc") is None
    assert totp.decrypt_secret(totp.encrypt_secret(secret)) == secret
    assert totp.decrypt_secret("garbage") is None
    assert totp.provisioning_uri(secret, "a@b.c").startswith("otpauth://totp/InterviewBox")


def test_totp_rfc6238_vector():
    # RFC 6238, SHA1, T=59 -> 94287082 (8 цифр); последние 6 цифр — 287082
    secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"  # base32("12345678901234567890")
    assert totp.code_at(secret, 59 // 30) == "287082"


# ------------------------------------------------------------------ журнал входов
async def test_login_events_are_recorded(app, client, make_user, session):
    u = await make_user()
    r = await client.post(f"{API}/auth/login", json={"email": u.email, "password": "wrong-pass"})
    assert r.status_code == 401
    r = await client.post(
        f"{API}/auth/login", json={"email": "nobody@example.com", "password": "x"}
    )
    assert r.status_code == 401
    r = await client.post(f"{API}/auth/login", json={"email": u.email, "password": PASSWORD})
    assert r.status_code == 200

    failed = await _events(session, "login_failed")
    assert {e.details["reason"] for e in failed} == {"bad_password", "unknown_email"}
    assert all(e.severity == "warning" for e in failed)
    ok = await _events(session, "login_success")
    assert len(ok) == 1 and ok[0].user_id == u.id


async def test_lockout_is_recorded_as_critical(client, make_user, session):
    u = await make_user()
    for _ in range(5):
        await client.post(f"{API}/auth/login", json={"email": u.email, "password": "wrong-pass"})
    locked = await _events(session, "account_locked")
    assert len(locked) == 1 and locked[0].severity == "critical"


async def test_non_admin_hitting_admin_api_is_recorded(user_client, session):
    assert (await user_client.get(f"{API}/admin/overview")).status_code == 403
    denied = await _events(session, "admin_access_denied")
    assert len(denied) == 1
    assert denied[0].user_id == user_client.user.id
    assert denied[0].details["path"] == f"{API}/admin/overview"


async def test_first_admin_login_from_ip_is_flagged(app, make_user, session):
    admin = await make_user(admin=True)
    c = await _login(app, admin.email)
    await c.aclose()
    c = await _login(app, admin.email)
    await c.aclose()
    # второй вход с того же IP уже не «новый»
    assert len(await _events(session, "admin_login_new_ip")) == 1


# ------------------------------------------------------------------ 2FA
async def _enable_mfa(c: httpx.AsyncClient) -> str:
    r = await c.post(f"{API}/auth/mfa/setup")
    assert r.status_code == 200, r.text
    secret = r.json()["secret"]
    assert (await c.get(f"{API}/auth/mfa")).json()["pending"] is True
    code = totp.code_at(secret, totp.current_step())
    r = await c.post(f"{API}/auth/mfa/enable", json={"code": code})
    assert r.status_code == 200, r.text
    assert r.json()["enabled"] is True
    return secret


async def test_mfa_enable_requires_code_on_login(app, admin_client, session):
    secret = await _enable_mfa(admin_client)
    # текущая сессия получила новые токены и продолжает работать
    assert (await admin_client.get(f"{API}/auth/me")).status_code == 200

    email = admin_client.user.email
    async with _client(app) as c:
        r = await c.post(f"{API}/auth/login", json={"email": email, "password": PASSWORD})
        assert r.status_code == 401
        assert r.json()["detail"] == "mfa_required"
        assert "access_token" not in c.cookies

        r = await c.post(
            f"{API}/auth/login", json={"email": email, "password": PASSWORD, "otp_code": "000000"}
        )
        if totp.verify(secret, "000000") is None:
            assert r.status_code == 401

        # код уже использованного шага (enable) не принимается повторно
        used = totp.code_at(secret, totp.current_step())
        r = await c.post(
            f"{API}/auth/login", json={"email": email, "password": PASSWORD, "otp_code": used}
        )
        assert r.status_code == 401

        nxt = totp.code_at(secret, totp.current_step() + 1)
        r = await c.post(
            f"{API}/auth/login", json={"email": email, "password": PASSWORD, "otp_code": nxt}
        )
        assert r.status_code == 200, r.text

    assert await _events(session, "mfa_enabled")
    assert await _events(session, "mfa_failed")


async def test_mfa_enable_revokes_other_sessions(app, admin_client):
    other = await _login(app, admin_client.user.email)
    try:
        await _enable_mfa(admin_client)
        assert (await other.get(f"{API}/auth/me")).status_code == 401
    finally:
        await other.aclose()


async def test_mfa_secret_is_encrypted_at_rest(admin_client, session):
    secret = await _enable_mfa(admin_client)
    stored = (
        await session.execute(
            text("SELECT totp_secret_encrypted FROM users WHERE id=:i"),
            {"i": admin_client.user.id},
        )
    ).scalar_one()
    assert secret not in stored
    assert totp.decrypt_secret(stored) == secret


async def test_mfa_disable_needs_valid_code(admin_client):
    secret = await _enable_mfa(admin_client)
    r = await admin_client.post(f"{API}/auth/mfa/disable", json={"code": "12345x"})
    assert r.status_code == 400
    nxt = totp.code_at(secret, totp.current_step() + 1)
    r = await admin_client.post(f"{API}/auth/mfa/disable", json={"code": nxt})
    assert r.status_code == 200
    assert r.json()["enabled"] is False


async def test_admin_can_reset_other_admins_mfa_but_not_own(app, admin_client, make_user):
    other = await make_user(admin=True)
    oc = await _login(app, other.email)
    try:
        await _enable_mfa(oc)
    finally:
        await oc.aclose()
    assert (await admin_client.delete(f"{API}/admin/users/{other.id}/mfa")).status_code == 204
    users = (await admin_client.get(f"{API}/users/", params={"q": other.email})).json()["items"]
    assert users[0]["mfa_enabled"] is False
    me = admin_client.user.id
    assert (await admin_client.delete(f"{API}/admin/users/{me}/mfa")).status_code == 409


# ------------------------------------------------------------------ сессии и блокировки
async def test_admin_revokes_user_sessions(admin_client, user_client, session):
    assert (await user_client.get(f"{API}/auth/me")).status_code == 200
    uid = user_client.user.id
    r = await admin_client.post(f"{API}/admin/users/{uid}/revoke-sessions")
    assert r.status_code == 200
    assert (await user_client.get(f"{API}/auth/me")).status_code == 401
    # refresh отозванным токеном тоже не проходит и попадает в журнал
    assert (await user_client.post(f"{API}/auth/refresh")).status_code == 401
    assert await _events(session, "revoked_token_used")
    assert await _events(session, "sessions_revoked")
    audit = (await session.scalars(select(AdminAuditLog))).all()
    assert any(a.entity_id == str(uid) and "revoke-sessions" in a.action for a in audit)


async def test_admin_unlocks_user(admin_client, client, make_user, session):
    u = await make_user()
    for _ in range(5):
        await client.post(f"{API}/auth/login", json={"email": u.email, "password": "wrong-pass"})
    r = await client.post(f"{API}/auth/login", json={"email": u.email, "password": PASSWORD})
    assert r.status_code == 401
    assert (await admin_client.post(f"{API}/admin/users/{u.id}/unlock")).status_code == 204
    r = await client.post(f"{API}/auth/login", json={"email": u.email, "password": PASSWORD})
    assert r.status_code == 200


# ------------------------------------------------------------------ CSRF / Origin
async def test_foreign_origin_mutation_is_rejected(user_client, session):
    r = await user_client.post(f"{API}/auth/logout", headers={"Origin": "https://evil.example.com"})
    assert r.status_code == 403
    assert r.json()["code"] == "origin_rejected"
    assert await _events(session, "origin_rejected")


async def test_same_host_and_allowed_origins_pass(user_client):
    r = await user_client.post(f"{API}/auth/logout", headers={"Origin": "http://test"})
    assert r.status_code == 200
    # безопасные методы не проверяются
    r = await user_client.get(f"{API}/questions/", headers={"Origin": "https://evil.example.com"})
    assert r.status_code != 403


# ------------------------------------------------------------------ журналы неизменяемы
async def test_journals_are_append_only(admin_client, user_client, session):
    await admin_client.post(f"{API}/admin/users/{user_client.user.id}/revoke-sessions")
    for table in ("security_events", "admin_audit_log"):
        with pytest.raises(DBAPIError):
            await session.execute(text(f"DELETE FROM {table}"))
        await session.rollback()
        with pytest.raises(DBAPIError):
            await session.execute(text(f"UPDATE {table} SET created_at = now()"))
        await session.rollback()


async def test_deleting_user_keeps_journal_rows(admin_client, make_user, session, client):
    u = await make_user()
    await client.post(f"{API}/auth/login", json={"email": u.email, "password": PASSWORD})
    assert (await admin_client.delete(f"{API}/users/{u.id}")).status_code == 204
    rows = await _events(session, "login_success")
    target = [e for e in rows if e.email == u.email]
    assert target and target[0].user_id is None


# ------------------------------------------------------------------ мониторинг
async def test_last_seen_is_tracked(user_client, session):
    from app.services import security_events

    security_events._last_seen_written.clear()
    assert (await user_client.get(f"{API}/auth/me")).status_code == 200
    seen = (
        await session.execute(
            text("SELECT last_seen_at FROM users WHERE id=:i"), {"i": user_client.user.id}
        )
    ).scalar_one()
    assert seen is not None


async def test_overview_and_activity(admin_client, user_client, session):
    r = await admin_client.get(f"{API}/admin/overview")
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["users_total"] == 2
    assert data["admins"] == 1 and data["admins_without_mfa"] == 1
    assert len(data["series"]) == 30
    assert sum(p["logins"] for p in data["series"]) >= 2

    r = await admin_client.get(f"{API}/admin/activity")
    assert r.status_code == 200, r.text
    kinds = {i["kind"] for i in r.json()["items"]}
    assert {"register", "login_success"} <= kinds

    r = await admin_client.get(
        f"{API}/admin/activity",
        params={"user_id": str(user_client.user.id), "kind": ["login_success"]},
    )
    items = r.json()["items"]
    assert items and all(i["user_id"] == str(user_client.user.id) for i in items)
    assert all(i["kind"] == "login_success" for i in items)

    r = await admin_client.get(f"{API}/admin/activity", params={"kind": ["bogus"]})
    assert r.json() == {"items": [], "has_more": False}


async def test_security_events_and_audit_endpoints(admin_client, user_client):
    await user_client.get(f"{API}/admin/overview")  # отказ в доступе
    await admin_client.post(f"{API}/admin/users/{user_client.user.id}/revoke-sessions")

    r = await admin_client.get(f"{API}/admin/security-events", params={"severity": "critical"})
    assert r.status_code == 200
    assert {e["event_type"] for e in r.json()["items"]} == {"admin_access_denied"}

    r = await admin_client.get(f"{API}/admin/security-events", params={"q": user_client.user.email})
    assert r.json()["total"] >= 2

    r = await admin_client.get(f"{API}/admin/audit-log", params={"method": "POST"})
    assert r.status_code == 200
    entry = r.json()["items"][0]
    assert entry["entity_id"] == str(user_client.user.id)
    assert entry["ip"]  # контекст запроса сохраняется

    assert "users" in (await admin_client.get(f"{API}/admin/audit-log/entities")).json()


async def test_user_details(admin_client, user_client):
    r = await admin_client.get(f"{API}/admin/users/{user_client.user.id}")
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["email"] == user_client.user.email
    assert data["stats"]["attempts_total"] == 0
    assert any(e["event_type"] == "login_success" for e in data["recent_security"])
    assert (await admin_client.get(f"{API}/admin/users/{admin_client.user.id}x")).status_code == 422


async def test_feedback_inbox(admin_client, user_client, session):
    session.add(
        Feedback(
            user_id=user_client.user.id, feedback_type="bug", subject="Сломалось", message="..."
        )
    )
    await session.commit()
    r = await admin_client.get(f"{API}/admin/feedback", params={"unread": True})
    assert r.json()["total"] == 1
    fid = r.json()["items"][0]["id"]
    assert r.json()["items"][0]["user_email"] == user_client.user.email
    assert (await admin_client.post(f"{API}/admin/feedback/{fid}/read")).status_code == 204
    r = await admin_client.get(f"{API}/admin/feedback", params={"unread": True})
    assert r.json()["total"] == 0
    overview = (await admin_client.get(f"{API}/admin/overview")).json()
    assert overview["feedback_unread"] == 0


async def test_users_list_sort_and_status_filter(admin_client, make_user):
    blocked = await make_user(is_active=False)
    locked = await make_user(locked_until=datetime.now(timezone.utc) + timedelta(minutes=5))
    r = await admin_client.get(f"{API}/users/", params={"status": "blocked"})
    assert [u["id"] for u in r.json()["items"]] == [str(blocked.id)]
    r = await admin_client.get(f"{API}/users/", params={"status": "locked"})
    assert [u["id"] for u in r.json()["items"]] == [str(locked.id)]
    r = await admin_client.get(f"{API}/users/", params={"status": "no_mfa_admins"})
    assert r.json()["total"] == 1
    r = await admin_client.get(
        f"{API}/users/", params={"sort_by": "created_at", "sort_dir": "desc"}
    )
    assert r.json()["items"][0]["id"] == str(locked.id)


async def test_admin_endpoints_require_admin(user_client, client):
    for path in (
        "/admin/overview",
        "/admin/activity",
        "/admin/security-events",
        "/admin/audit-log",
        "/admin/feedback",
    ):
        assert (await user_client.get(f"{API}{path}")).status_code == 403
        assert (await client.get(f"{API}{path}")).status_code == 401


async def test_reset_mfa_cli(admin_client, session):
    from app.scripts import reset_mfa

    await _enable_mfa(admin_client)
    assert await reset_mfa.main(admin_client.user.email.upper()) == 0
    status = (await admin_client.get(f"{API}/auth/mfa")).status_code
    assert status == 401  # сессии отозваны
    assert await reset_mfa.main("nobody@example.com") == 1
    events = await _events(session, "mfa_disabled")
    assert events and events[-1].details == {"reset_by_cli": True}


def test_reset_mfa_cli_starts_in_a_clean_interpreter():
    """``python -m app.scripts.reset_mfa`` импортируется без циклов (как на сервере)."""
    import subprocess
    import sys

    result = subprocess.run(
        [sys.executable, "-c", "import app.scripts.reset_mfa"],
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert result.returncode == 0, result.stderr


async def test_review_critical_events_resets_overview_counter(admin_client, user_client, session):
    await user_client.get(f"{API}/admin/overview")  # критическое: попытка входа в админку
    data = (await admin_client.get(f"{API}/admin/overview")).json()
    assert data["critical_unreviewed"] == 1 and data["security_reviewed_at"] is None

    r = await admin_client.post(f"{API}/admin/security-events/review")
    assert r.status_code == 200
    data = (await admin_client.get(f"{API}/admin/overview")).json()
    assert data["critical_unreviewed"] == 0
    assert data["security_reviewed_at"] is not None
    # журнал не тронут, сутки по-прежнему считают событие
    assert data["critical_events_24h"] == 1
    assert len(await _events(session, "admin_access_denied")) == 1

    await user_client.get(f"{API}/admin/audit-log")  # новое критическое после отметки
    data = (await admin_client.get(f"{API}/admin/overview")).json()
    assert data["critical_unreviewed"] == 1

    audit = (await session.scalars(select(AdminAuditLog))).all()
    assert any(a.action == "POST /api/v1/admin/security-events/review" for a in audit)
    assert any(a.entity == "security-events" for a in audit)


async def test_review_is_per_admin(app, admin_client, user_client, make_user):
    await user_client.get(f"{API}/admin/overview")
    other = await make_user(admin=True)
    oc = await _login(app, other.email)
    try:
        await admin_client.post(f"{API}/admin/security-events/review")
        assert (await admin_client.get(f"{API}/admin/overview")).json()["critical_unreviewed"] == 0
        assert (await oc.get(f"{API}/admin/overview")).json()["critical_unreviewed"] == 1
    finally:
        await oc.aclose()
