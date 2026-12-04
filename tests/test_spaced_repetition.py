"""Интервальные повторения: расписание, очередь «На сегодня» и готовность."""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import func, select, update

from app.db.models.question_utils import QuestionAttempt, QuestionCompletion
from app.services.spaced_repetition import REVIEW_TZ, ReviewState, review_day, schedule
from tests.factories import make_category, make_question

NOW = datetime(2026, 12, 7, 12, 0, tzinfo=timezone.utc)  # 15:00 по Москве


def moscow_midnight(days: int) -> datetime:
    return datetime(2026, 12, 7 + days, tzinfo=REVIEW_TZ).astimezone(timezone.utc)


# ==================== Правила расписания ====================


@pytest.mark.parametrize(("level", "days"), [("failed", 1), ("partial", 3), ("passed", 7)])
def test_first_mark_schedules_from_start_of_moscow_day(level, days):
    state = schedule(None, level, NOW)
    assert state == ReviewState(level, 1 if level == "passed" else 0, moscow_midnight(days))


def test_late_evening_mark_counts_from_moscow_date():
    # 23:30 по Москве — это ещё 7 декабря, завтра — 8-е, а не 9-е
    late = datetime(2026, 12, 7, 23, 30, tzinfo=REVIEW_TZ)
    assert review_day(late, 1) == moscow_midnight(1)


def test_passed_climbs_the_ladder_only_when_due():
    state = schedule(None, "passed", NOW)
    intervals = []
    for _ in range(5):
        now = state.next_review_at
        state = schedule(state, "passed", now)
        intervals.append((state.next_review_at - now).days)
    assert intervals == [21, 60, 150, 150, 150]
    assert state.stage == 4


def test_same_level_before_due_changes_nothing():
    for level in ("passed", "partial", "failed"):
        state = schedule(None, level, NOW)
        assert schedule(state, level, NOW + timedelta(hours=1)) is None


def test_worse_answer_resets_the_streak():
    state = ReviewState("passed", 3, NOW + timedelta(days=30))
    assert schedule(state, "partial", NOW) == ReviewState("partial", 0, moscow_midnight(3))
    assert schedule(state, "failed", NOW) == ReviewState("failed", 0, moscow_midnight(1))
    # после провала «прошёл» снова начинается с 7 дней
    again = schedule(ReviewState("failed", 0, NOW), "passed", NOW)
    assert again == ReviewState("passed", 1, moscow_midnight(7))


# ==================== API ====================


async def mastery(client, qid, level):
    return await client.put(f"/api/v1/questions/{qid}/mastery", json={"level": level})


async def make_due(session, qid, *, overdue_days: float = 0.0, interval_days: float = 7.0):
    """Сдвигает отметку в прошлое: срок наступил ``overdue_days`` назад."""
    now = datetime.now(timezone.utc)
    due_at = now - timedelta(days=overdue_days, seconds=1)
    await session.execute(
        update(QuestionCompletion)
        .where(QuestionCompletion.question_id == qid)
        .values(next_review_at=due_at, completed_at=due_at - timedelta(days=interval_days))
    )
    await session.commit()


async def attempts(session) -> int:
    return await session.scalar(select(func.count()).select_from(QuestionAttempt))


async def test_mastery_returns_next_review_and_logs_one_attempt(user_client, session):
    cat = await make_category(session)
    q = await make_question(session, cat)
    first = (await mastery(user_client, q.id, "passed")).json()
    assert first["level"] == "passed" and first["next_review_at"]
    days = (datetime.fromisoformat(first["next_review_at"]) - datetime.now(timezone.utc)).days
    assert 6 <= days <= 7

    # двойной клик и повторная проверка до срока — тот же срок, без новой попытки
    again = (await mastery(user_client, q.id, "passed")).json()
    assert again["next_review_at"] == first["next_review_at"]
    assert (await user_client.post(f"/api/v1/questions/{q.id}/complete")).status_code == 200
    assert await attempts(session) == 1

    cleared = (await mastery(user_client, q.id, None)).json()
    assert cleared["next_review_at"] is None


async def test_due_question_shows_up_everywhere_and_leaves_after_review(user_client, session):
    cat = await make_category(session)
    due_q, fresh_q = await make_question(session, cat), await make_question(session, cat)
    for q in (due_q, fresh_q):
        await mastery(user_client, q.id, "passed")
    await make_due(session, due_q.id)

    progress = (await user_client.get("/api/v1/me/progress")).json()
    assert progress["due_ids"] == [str(due_q.id)]
    assert sorted(progress["completed_ids"]) == sorted([str(due_q.id), str(fresh_q.id)])
    listed = await user_client.get("/api/v1/questions/", params={"progress": "due"})
    assert [i["id"] for i in listed.json()["items"]] == [str(due_q.id)]
    stats = (await user_client.get("/api/v1/questions/completion/stats")).json()
    assert stats["due_count"] == 1
    (by_cat,) = (await user_client.get("/api/v1/questions/completion/stats-by-category")).json()[
        "items"
    ]
    assert by_cat["due_count"] == 1

    # повторил успешно — следующая ступень (21 день), попытка записана
    body = (await mastery(user_client, due_q.id, "passed")).json()
    days = (datetime.fromisoformat(body["next_review_at"]) - datetime.now(timezone.utc)).days
    assert 20 <= days <= 21
    stage = await session.scalar(
        select(QuestionCompletion.stage).where(QuestionCompletion.question_id == due_q.id)
    )
    assert stage == 2
    assert await attempts(session) == 3
    assert (await user_client.get("/api/v1/me/progress")).json()["due_ids"] == []


async def test_readiness_weighs_levels_and_fades_after_due_date(user_client, session):
    cat = await make_category(session)
    passed, partial, failed, _new = [await make_question(session, cat) for _ in range(4)]
    for q, level in ((passed, "passed"), (partial, "partial"), (failed, "failed")):
        await mastery(user_client, q.id, level)

    async def readiness():
        stats = (await user_client.get("/api/v1/questions/completion/stats")).json()
        (by_cat,) = (
            await user_client.get("/api/v1/questions/completion/stats-by-category")
        ).json()["items"]
        assert by_cat["readiness"] == stats["readiness"]
        return stats["readiness"], stats["overall_percentage"]

    # 1 + 0.5 + 0 + 0 из 4; «пройдено» по-прежнему считает только passed
    assert await readiness() == (37.5, 25.0)
    # просрочка на один интервал — знание вдвое слабее: (0.5 + 0.5) / 4
    await make_due(session, passed.id, overdue_days=7, interval_days=7)
    assert await readiness() == (25.0, 25.0)


async def test_parallel_reviews_advance_the_streak_once(user_client, session):
    import asyncio

    cat = await make_category(session)
    q = await make_question(session, cat)
    await mastery(user_client, q.id, "passed")
    await make_due(session, q.id)
    responses = await asyncio.gather(*[mastery(user_client, q.id, "passed") for _ in range(6)])
    assert [r.status_code for r in responses] == [200] * 6
    assert await session.scalar(select(QuestionCompletion.stage)) == 2
    assert await attempts(session) == 2
