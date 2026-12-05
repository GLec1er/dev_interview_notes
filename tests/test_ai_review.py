"""ИИ-проверка ответа на собеседовании: провайдер подменён httpx.MockTransport."""

import json
from decimal import Decimal

import httpx
import pytest
from sqlalchemy import select

from app.core.configs import settings
from app.core.configs.ai import AISettings
from app.db.models.ai_review import AIReview
from app.db.models.question import Answer
from app.routers.ai_review import get_ai_client
from app.services.ai_review import blocks_to_text
from tests.factories import make_category, make_question

REVIEW = {
    "summary": "В целом верно, но без деталей.",
    "strengths": ["Верно назван ABCMeta", "  "],
    "gaps": ["Не сказано, когда возникает TypeError"],
    "mistakes": [],
    "score": 6,
    "improved_answer": "Абстрактный класс…",
    "follow_up": "Чем ABC отличается от Protocol?",
}


def completion(content, finish_reason="stop", usage=None):
    return {
        "choices": [
            {"finish_reason": finish_reason, "message": {"role": "assistant", "content": content}}
        ],
        "usage": usage or {"prompt_tokens": 1000, "completion_tokens": 500},
    }


@pytest.fixture
def ai_on(monkeypatch):
    def configure(**env):
        values = {"AI_API_KEY": "test-key", "AI_DAILY_LIMIT_PER_USER": 3, **env}
        monkeypatch.setattr(settings, "ai", AISettings(**values))

    configure()
    return configure


@pytest.fixture
def provider(app):
    """Фальшивый провайдер: ``provider.reply`` — (status, json); запросы копятся в ``calls``."""

    class Provider:
        reply = (200, completion(json.dumps(REVIEW)))
        calls: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        Provider.calls.append(request)
        status, body = Provider.reply
        if isinstance(body, Exception):
            raise body
        return httpx.Response(status, json=body)

    async def override():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as c:
            yield c

    app.dependency_overrides[get_ai_client] = override
    yield Provider
    app.dependency_overrides.pop(get_ai_client, None)


async def question_with_answer(session):
    cat = await make_category(session, "Python")
    q = await make_question(
        session,
        cat,
        "Как работают ABC?",
        difficulty="medium",
        content=[{"type": "paragraph", "data": {"text": "Что такое abc.ABC?"}}],
    )
    session.add(
        Answer(
            question_id=q.id,
            is_published=True,
            content=[{"type": "paragraph", "data": {"text": "ЭТАЛОН: ABCMeta запрещает Cls()"}}],
        )
    )
    await session.commit()
    return q


async def rows(session):
    return (await session.execute(select(AIReview))).scalars().all()


async def test_review_returns_structured_feedback_and_records_usage(
    ai_on, provider, user_client, session
):
    q = await question_with_answer(session)
    r = await user_client.post(
        f"/api/v1/questions/{q.id}/ai-review", json={"answer": "  Мой ответ  "}
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["score"] == 6
    assert body["strengths"] == ["Верно назван ABCMeta"]  # пустые пункты отброшены
    assert body["used_today"] == 1 and body["daily_limit"] == 3
    assert body["model"] == "openai/gpt-5.6-luna"

    (req,) = provider.calls
    assert str(req.url) == "https://api.proxyapi.ru/v1/chat/completions"
    assert req.headers["Authorization"] == "Bearer test-key"
    sent = json.loads(req.content)
    assert sent["model"] == "openai/gpt-5.6-luna"
    assert sent["response_format"]["json_schema"]["strict"] is True
    data = json.loads(sent["messages"][1]["content"])
    # ответ кандидата и эталон уходят данными, а не частью системного промпта
    assert data["candidate_answer"] == "Мой ответ"
    assert "ЭТАЛОН" in data["reference_answer"]
    assert data["question"]["difficulty"] == "medium"
    assert "Мой ответ" not in sent["messages"][0]["content"]

    session.expire_all()
    (row,) = await rows(session)
    assert (row.status, row.score, row.prompt_tokens, row.completion_tokens) == (
        "completed",
        6,
        1000,
        500,
    )
    assert row.cost_rub == Decimal("0.24")  # 1000*60/1e6 + 500*360/1e6


async def test_status_reports_disabled_without_key(monkeypatch, user_client):
    monkeypatch.setattr(settings, "ai", AISettings(AI_API_KEY=""))
    r = await user_client.get("/api/v1/me/ai-review/status")
    assert r.json() == {"enabled": False, "model": None, "daily_limit": 30, "used_today": 0}


async def test_disabled_returns_503_without_calling_provider(
    monkeypatch, provider, user_client, session
):
    monkeypatch.setattr(settings, "ai", AISettings(AI_API_KEY=""))
    q = await question_with_answer(session)
    r = await user_client.post(f"/api/v1/questions/{q.id}/ai-review", json={"answer": "x"})
    assert r.status_code == 503 and r.json()["code"] == "ai_disabled"
    assert provider.calls == []


async def test_non_ascii_key_is_502_without_reserving_limit(ai_on, provider, user_client, session):
    ai_on(AI_API_KEY="sk-ключ-0123456789")
    q = await question_with_answer(session)
    r = await user_client.post(f"/api/v1/questions/{q.id}/ai-review", json={"answer": "x"})
    assert r.status_code == 502 and r.json()["code"] == "ai_unavailable"
    assert provider.calls == []
    assert await rows(session) == []


async def test_daily_limit_counts_failed_calls_too(ai_on, provider, user_client, session):
    ai_on(AI_DAILY_LIMIT_PER_USER=2)
    q = await question_with_answer(session)
    url = f"/api/v1/questions/{q.id}/ai-review"
    provider.reply = (500, {"error": "boom"})
    assert (await user_client.post(url, json={"answer": "a"})).status_code == 502
    provider.reply = (200, completion(json.dumps(REVIEW)))
    assert (await user_client.post(url, json={"answer": "a"})).status_code == 200
    r = await user_client.post(url, json={"answer": "a"})
    assert r.status_code == 429 and r.json()["code"] == "ai_limit"
    assert len(provider.calls) == 2
    status = (await user_client.get("/api/v1/me/ai-review/status")).json()
    assert status == {
        "enabled": True,
        "model": "openai/gpt-5.6-luna",
        "daily_limit": 2,
        "used_today": 2,
    }


@pytest.mark.parametrize(
    "reply",
    [
        (200, completion("not json")),
        (200, completion(json.dumps({**REVIEW, "score": 42}))),
        (200, completion(json.dumps(REVIEW), finish_reason="length")),
        (401, {"error": "bad key"}),
        (200, httpx.ConnectTimeout("slow")),
    ],
    ids=["bad-json", "score-out-of-range", "cut-off", "provider-401", "timeout"],
)
async def test_unusable_provider_output_is_502_and_marked_failed(
    reply, ai_on, provider, user_client, session
):
    provider.reply = reply
    q = await question_with_answer(session)
    r = await user_client.post(f"/api/v1/questions/{q.id}/ai-review", json={"answer": "a"})
    assert r.status_code == 502 and r.json()["code"] == "ai_unavailable"
    assert "bad key" not in r.text  # детали провайдера только в лог
    session.expire_all()
    assert [row.status for row in await rows(session)] == ["failed"]


async def test_pending_review_blocks_a_parallel_one(ai_on, provider, user_client, session):
    q = await question_with_answer(session)
    session.add(
        AIReview(user_id=user_client.user.id, question_id=q.id, model="m", status="pending")
    )
    await session.commit()
    r = await user_client.post(f"/api/v1/questions/{q.id}/ai-review", json={"answer": "a"})
    assert r.status_code == 409 and r.json()["code"] == "ai_busy"
    assert provider.calls == []


async def test_invisible_question_is_404_and_does_not_use_the_limit(
    ai_on, provider, user_client, session
):
    cat = await make_category(session)
    q = await make_question(session, cat, published=False)
    r = await user_client.post(f"/api/v1/questions/{q.id}/ai-review", json={"answer": "a"})
    assert r.status_code == 404
    assert provider.calls == [] and await rows(session) == []


async def test_blank_or_huge_answer_is_rejected(ai_on, provider, user_client, session):
    q = await question_with_answer(session)
    url = f"/api/v1/questions/{q.id}/ai-review"
    assert (await user_client.post(url, json={"answer": "   "})).status_code == 422
    assert (await user_client.post(url, json={"answer": "x" * 5001})).status_code == 422
    assert provider.calls == []


def test_blocks_to_text_keeps_prose_and_code_but_drops_mermaid_and_sources():
    blocks = [
        {"type": "paragraph", "data": {"text": "Суть"}},
        {"type": "code", "data": {"code": "print(1)", "language": "python"}},
        {"type": "diagram", "data": {"code": "graph TD; A-->B", "caption": "Поток"}},
        {"type": "warning", "data": {"text": "Осторожно"}},
        {"type": "heading", "data": {"text": "Источники", "level": 2}},
        {"type": "paragraph", "data": {"text": "https://example.com"}},
    ]
    out = blocks_to_text(blocks, 10_000)
    assert "Суть" in out and "print(1)" in out and "Поток" in out and "Осторожно" in out
    assert "A-->B" not in out and "example.com" not in out
    assert len(blocks_to_text(blocks, 5)) == 5


def test_blocks_to_text_describes_practice_tasks_by_language():
    python = [{"type": "practice", "data": {"lang": "python", "entry": "two_sum", "cases": []}}]
    sql = [{"type": "practice", "data": {"lang": "sql", "schema_sql": "CREATE TABLE t (x int);"}}]
    assert "Python function `two_sum`" in blocks_to_text(python, 10_000)
    out = blocks_to_text(sql, 10_000)
    assert "PostgreSQL query" in out and "NULLs" in out and "Python" not in out
    # схема и тесты в промпт не попадают: оценивается только объяснение
    assert "CREATE TABLE" not in out


def test_blocks_to_text_scopes_constructor_with_text_to_the_written_part():
    pieces = [{"id": "a", "text": "Шаг A"}, {"id": "b", "text": "Шаг B"}]
    question = [
        {"type": "paragraph", "data": {"text": "Условие"}},
        {
            "type": "constructor",
            "data": {
                "kind": "sequence",
                "mode": "with_text",
                "prompt": "Соберите",
                "text_prompt": "Объясните сложность",
                "pieces": pieces,
            },
        },
    ]
    out = blocks_to_text(question, 10_000)
    assert "Grade ONLY the written answer" in out and "Объясните сложность" in out
    # куски задания модели не нужны: порядок она оценивать не должна
    assert "Шаг A" not in out
    replace_only = [{"type": "constructor", "data": {"kind": "sequence", "pieces": pieces}}]
    assert blocks_to_text(replace_only, 10_000) == ""

    solution = [
        {"id": "a", "text": "Шаг A", "indent": 0},
        {"id": "b", "text": "Шаг B", "indent": 1},
    ]
    reference = blocks_to_text(
        [{"type": "constructor", "data": {"kind": "sequence", "solution": solution}}], 10_000
    )
    assert "1. Шаг A" in reference and "2.   Шаг B" in reference


def test_blocks_to_text_renders_constructor_schema():
    question = [
        {
            "type": "constructor",
            "data": {
                "kind": "schema",
                "mode": "with_text",
                "prompt": "Разложите",
                "text_prompt": "Объясните 3NF",
                "tables": ["users", "posts"],
                "pieces": [{"id": "a", "text": "user_id"}],
            },
        }
    ]
    out = blocks_to_text(question, 10_000)
    assert "database schema" in out and "Объясните 3NF" in out and "user_id" not in out
    schema = [
        {"name": "users", "fields": [{"name": "id"}]},
        {"name": "posts", "fields": [{"name": "id"}, {"name": "user_id", "ref": "users"}]},
    ]
    reference = blocks_to_text(
        [{"type": "constructor", "data": {"kind": "schema", "schema": schema}}], 10_000
    )
    assert "users(id); posts(id, user_id -> users)" in reference
