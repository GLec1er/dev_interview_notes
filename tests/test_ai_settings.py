"""Управление ИИ-проверкой из админки: ключ в БД зашифрован, строка админки важнее .env."""
# ruff: noqa: F401, F811  (фикстура provider импортируется из test_ai_review)

import json

import pytest
from cryptography.fernet import Fernet
from sqlalchemy import select

from app.core.configs import settings
from app.core.configs.ai import AISettings
from app.db.models.ai_settings import AISettingsRow
from app.db.models.auth import AdminAuditLog
from tests.test_ai_review import REVIEW, completion, provider, question_with_answer

URL = "/api/v1/admin/ai-settings"
KEY = "sk-proxyapi-0123456789abcd"


@pytest.fixture
def no_env_key(monkeypatch):
    monkeypatch.setattr(settings, "ai", AISettings(AI_API_KEY=""))


async def test_defaults_come_from_env(no_env_key, admin_client):
    r = await admin_client.get(URL)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["enabled"] is True and body["effective_enabled"] is False
    assert (body["key_set"], body["key_source"], body["key_hint"]) == (False, None, None)
    assert body["model"] == "openai/gpt-5.6-luna" and body["daily_limit_per_user"] == 30
    assert {m["id"] for m in body["models"]} >= {"openai/gpt-5.6-luna"}
    assert body["usage"]["today_reviews"] == 0


async def test_saved_key_is_encrypted_and_used_for_reviews(
    no_env_key,
    admin_client,
    user_client,
    provider,
    session,
):
    r = await admin_client.put(
        URL, json={"api_key": f"  {KEY} ", "model": "openai/gpt-5-mini", "daily_limit_per_user": 5}
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["effective_enabled"] is True
    assert (body["key_source"], body["key_hint"]) == ("admin", "…abcd")
    assert KEY not in r.text

    row = await session.scalar(select(AISettingsRow))
    assert row is not None and row.api_key_encrypted and KEY not in row.api_key_encrypted
    audit = (await session.execute(select(AdminAuditLog))).scalars().all()
    assert audit and all(KEY not in json.dumps(a.diff) for a in audit)
    assert audit[-1].diff["api_key"] == "replaced"

    status = (await user_client.get("/api/v1/me/ai-review/status")).json()
    assert status == {
        "enabled": True,
        "model": "openai/gpt-5-mini",
        "daily_limit": 5,
        "used_today": 0,
    }
    q = await question_with_answer(session)
    rv = await user_client.post(f"/api/v1/questions/{q.id}/ai-review", json={"answer": "a"})
    assert rv.status_code == 200, rv.text
    (req,) = provider.calls
    assert req.headers["Authorization"] == f"Bearer {KEY}"
    assert json.loads(req.content)["model"] == "openai/gpt-5-mini"


async def test_switch_off_disables_reviews_even_with_env_key(
    monkeypatch,
    admin_client,
    user_client,
    provider,
    session,
):
    monkeypatch.setattr(settings, "ai", AISettings(AI_API_KEY="env-key-123456789"))
    assert (await user_client.get("/api/v1/me/ai-review/status")).json()["enabled"] is True
    assert (await admin_client.put(URL, json={"enabled": False})).json()["key_source"] == "env"
    assert (await user_client.get("/api/v1/me/ai-review/status")).json()["enabled"] is False
    q = await question_with_answer(session)
    r = await user_client.post(f"/api/v1/questions/{q.id}/ai-review", json={"answer": "a"})
    assert r.status_code == 503 and provider.calls == []


async def test_clear_key_and_reset_fields_fall_back_to_env(monkeypatch, admin_client):
    monkeypatch.setattr(settings, "ai", AISettings(AI_API_KEY="env-key-123456789"))
    await admin_client.put(URL, json={"api_key": KEY, "model": "openai/gpt-5-mini"})
    body = (await admin_client.put(URL, json={"clear_api_key": True, "model": None})).json()
    assert (body["key_source"], body["key_hint"], body["model"]) == (
        "env",
        "…6789",
        "openai/gpt-5.6-luna",
    )


async def test_key_encrypted_with_another_secret_is_reported(no_env_key, admin_client, session):
    await admin_client.put(URL, json={"api_key": KEY})
    # так выглядит ключ, зашифрованный до смены SECRET_KEY
    row = await session.scalar(select(AISettingsRow))
    row.api_key_encrypted = Fernet(Fernet.generate_key()).encrypt(KEY.encode()).decode()
    await session.commit()
    body = (await admin_client.get(URL)).json()
    assert body["key_unreadable"] is True and body["effective_enabled"] is False


@pytest.mark.parametrize(
    "payload",
    [
        {"api_key": "two words"},
        {"api_key": "sk-ключ-0123456789"},
        {"api_key": "sk-caf\u00e9-0123456789"},
        {"api_key": "sk-\x7f-0123456789"},
        {"model": "bad model!"},
        {"daily_limit_per_user": -1},
        {"daily_limit_per_user": 100000},
    ],
)
async def test_update_validates_input(admin_client, payload):
    assert (await admin_client.put(URL, json=payload)).status_code == 422


@pytest.mark.parametrize(
    ("reply", "ok", "message"),
    [
        ((200, completion(json.dumps(REVIEW))), True, "Ключ работает"),
        ((401, {"error": "bad"}), False, "Ключ не принят"),
        ((402, {"error": "no money"}), False, "Недостаточно средств"),
    ],
)
async def test_connection_check(no_env_key, admin_client, provider, reply, ok, message):
    provider.reply = reply
    r = await admin_client.post(f"{URL}/test", json={"api_key": KEY})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["ok"] is ok and message in body["message"]
    (req,) = provider.calls
    assert req.headers["Authorization"] == f"Bearer {KEY}"


async def test_connection_check_without_key_does_not_call_provider(
    no_env_key,
    admin_client,
    provider,
):
    body = (await admin_client.post(f"{URL}/test", json={})).json()
    assert body == {"ok": False, "model": "openai/gpt-5.6-luna", "message": "Ключ не задан"}
    assert provider.calls == []


@pytest.mark.parametrize("bad_key", ["sk-ключ-0123456789", "sk-caf\u00e9", "sk-\u2028x"])
async def test_connection_check_rejects_non_ascii_key(no_env_key, admin_client, provider, bad_key):
    """Не-ASCII ключ не кодируется в заголовок Authorization: 422 вместо 500 от httpx."""
    r = await admin_client.post(f"{URL}/test", json={"api_key": bad_key})
    assert r.status_code == 422, r.text
    assert provider.calls == []


async def test_connection_check_reports_non_ascii_env_key(monkeypatch, admin_client, provider):
    monkeypatch.setattr(settings, "ai", AISettings(AI_API_KEY="sk-ключ-0123456789"))
    r = await admin_client.post(f"{URL}/test", json={})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["ok"] is False and "недопустимые символы" in body["message"]
    assert provider.calls == []
