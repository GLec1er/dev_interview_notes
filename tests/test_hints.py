"""Лестница подсказок: hints в YAML, импорт, карточка вопроса, потолок оценки, учёт в истории."""
# ruff: noqa: F811 — фикстуры ai_on и provider импортированы из test_ai_review

import json
import textwrap

import pytest
from sqlalchemy import select

from app.content.importer import apply_content
from app.content.loader import load_content
from app.db.models.question import Question
from app.db.models.question_utils import QuestionAttempt, QuestionCompletion
from app.services.hints import cap_level, cap_score
from tests.factories import make_category, make_question
from tests.test_ai_review import (  # noqa: F401 — фикстуры ai_on и provider
    REVIEW,
    ai_on,
    completion,
    provider,
    question_with_answer,
)
from tests.test_content_import import make_catalog

HINT_1 = "С какой стороны интерпретатор держит блокировку и когда её отпускает?"
HINT_2 = (
    "1. Зачем нужен GIL.\n2. Когда поток отпускает его.\n3. Что это значит для CPU- и IO-задач."
)

# ==================== Правило ====================


@pytest.mark.parametrize(
    ("score", "hints", "expected"),
    [(10, 0, 10), (9, 1, 8), (7, 1, 7), (9, 2, 6), (4, 2, 4), (10, 5, 6)],
)
def test_score_cap_by_hints(score, hints, expected):
    assert cap_score(score, hints) == expected


def test_level_cap_lets_one_hint_pass_but_not_two():
    assert cap_level("passed", 1) == "passed"
    assert cap_level("passed", 2) == "partial"
    assert cap_level("failed", 2) == "failed"


# ==================== Контент ====================


def add_hints(root, hints: list[str]) -> None:
    path = root / "questions/python/gil.yaml"
    body = "hints:\n" + "".join(f"  - {json.dumps(h, ensure_ascii=False)}\n" for h in hints)
    path.write_text(path.read_text(encoding="utf-8") + textwrap.dedent(body), encoding="utf-8")


def test_loader_reads_two_hints(tmp_path):
    root = make_catalog(tmp_path)
    add_hints(root, [HINT_1, HINT_2])
    content = load_content(root)
    assert content.errors == []
    assert next(q for q in content.questions if q.slug == "gil").hints == [HINT_1, HINT_2]


@pytest.mark.parametrize(
    ("hints", "needle"),
    [
        ([HINT_1], "ровно две"),
        ([HINT_1, HINT_2, HINT_2], "ровно две"),
        (["Коротко", HINT_2], "hints[1]"),
        ([HINT_1, "1. Мало"], "hints[2]"),
    ],
)
def test_loader_rejects_wrong_hints(tmp_path, hints, needle):
    root = make_catalog(tmp_path)
    add_hints(root, hints)
    errors = load_content(root).errors
    assert any("gil.yaml" in e and needle in e for e in errors), errors


def test_real_catalog_hints_are_valid():
    content = load_content()
    assert not [e for e in content.errors if "hints" in e]


async def test_import_stores_hints_and_card_returns_them(engine, session, tmp_path, user_client):
    root = make_catalog(tmp_path)
    add_hints(root, [HINT_1, HINT_2])
    await apply_content(load_content(root))
    question = await session.scalar(select(Question).where(Question.slug == "gil"))
    assert question.hints == [HINT_1, HINT_2]

    card = (await user_client.get("/api/v1/questions/by-slug/gil")).json()
    assert card["hints"] == [HINT_1, HINT_2]


# ==================== Самооценка ====================


async def test_mastery_with_two_hints_counts_as_partial_and_logs_hints(user_client, session):
    cat = await make_category(session)
    q = await make_question(session, cat)
    r = await user_client.put(
        f"/api/v1/questions/{q.id}/mastery", json={"level": "passed", "hints": 2}
    )
    assert r.status_code == 200, r.text
    assert r.json()["level"] == "partial"
    completion_row = await session.scalar(
        select(QuestionCompletion).where(QuestionCompletion.question_id == q.id)
    )
    assert completion_row.level == "partial"
    attempt = await session.scalar(
        select(QuestionAttempt).where(QuestionAttempt.question_id == q.id)
    )
    assert (attempt.level, attempt.hints_used) == ("partial", 2)


async def test_mastery_with_one_hint_still_passes(user_client, session):
    cat = await make_category(session)
    q = await make_question(session, cat)
    r = await user_client.put(
        f"/api/v1/questions/{q.id}/mastery", json={"level": "passed", "hints": 1}
    )
    assert r.json()["level"] == "passed"
    attempt = await session.scalar(
        select(QuestionAttempt).where(QuestionAttempt.question_id == q.id)
    )
    assert attempt.hints_used == 1


async def test_mastery_rejects_hint_count_out_of_range(user_client, session):
    cat = await make_category(session)
    q = await make_question(session, cat)
    r = await user_client.put(
        f"/api/v1/questions/{q.id}/mastery", json={"level": "passed", "hints": 3}
    )
    assert r.status_code == 422


# ==================== ИИ-проверка ====================


async def test_ai_review_sees_taken_hints_and_caps_score(ai_on, provider, user_client, session):
    q = await question_with_answer(session)
    q.hints = [HINT_1, HINT_2]
    await session.commit()
    provider.calls.clear()
    provider.reply = (200, completion(json.dumps({**REVIEW, "score": 9})))

    r = await user_client.post(
        f"/api/v1/questions/{q.id}/ai-review", json={"answer": "Мой ответ", "hints": 1}
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["score"], body["raw_score"], body["hints"]) == (8, 9, 1)

    (req,) = provider.calls
    data = json.loads(json.loads(req.content)["messages"][1]["content"])
    # модель видит только взятые подсказки
    assert data["hints_taken"] == [HINT_1]


async def test_ai_review_without_hints_keeps_score(ai_on, provider, user_client, session):
    q = await question_with_answer(session)
    provider.calls.clear()
    provider.reply = (200, completion(json.dumps({**REVIEW, "score": 9})))
    body = (
        await user_client.post(f"/api/v1/questions/{q.id}/ai-review", json={"answer": "Ответ"})
    ).json()
    assert (body["score"], body["raw_score"], body["hints"]) == (9, 9, 0)
    data = json.loads(json.loads(provider.calls[0].content)["messages"][1]["content"])
    assert data["hints_taken"] == []


async def test_interview_list_with_content_carries_hints(user_client, session):
    """Собеседование берёт вопросы списком ?include=content: подсказки нужны и там (шкала, лестница)."""
    cat = await make_category(session)
    q = await make_question(session, cat, hints=[HINT_1, HINT_2])
    await session.commit()
    body = (await user_client.get("/api/v1/questions/", params={"include": "content"})).json()
    item = next(i for i in body["items"] if i["id"] == str(q.id))
    assert item["hints"] == [HINT_1, HINT_2]
    plain = (await user_client.get("/api/v1/questions/")).json()
    assert "hints" not in next(i for i in plain["items"] if i["id"] == str(q.id))
