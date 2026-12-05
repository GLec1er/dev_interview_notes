"""Заметки к вопросам, цель на день и серия, история оценок."""

from datetime import date, datetime, timedelta, timezone

from sqlalchemy import update

from app.db.models.ai_review import AIReview
from app.db.models.question_utils import QuestionAttempt
from app.services.spaced_repetition import REVIEW_TZ
from app.services.study import attach_ai_scores, compute_streak, get_streak
from tests.factories import make_category, make_question

API = "/api/v1"
TODAY = date(2026, 12, 8)


async def mastery(client, qid, level):
    r = await client.put(f"{API}/questions/{qid}/mastery", json={"level": level})
    assert r.status_code == 200, r.text


# ==================== Заметки ====================


async def test_note_lifecycle_and_list(user_client, session):
    cat = await make_category(session)
    q1, q2 = await make_question(session, cat), await make_question(session, cat)

    assert (await user_client.get(f"{API}/me/notes")).json() == {"items": []}
    r = await user_client.put(f"{API}/questions/{q1.id}/note", json={"text": "  путаю с GIL  "})
    assert r.status_code == 200 and r.json()["text"] == "путаю с GIL"
    await user_client.put(f"{API}/questions/{q2.id}/note", json={"text": "спросили в X"})
    # перезапись — та же строка, свежие сверху
    await user_client.put(f"{API}/questions/{q1.id}/note", json={"text": "путаю с asyncio"})
    items = (await user_client.get(f"{API}/me/notes")).json()["items"]
    assert [(i["question_id"], i["text"]) for i in items] == [
        (str(q1.id), "путаю с asyncio"),
        (str(q2.id), "спросили в X"),
    ]

    # пустой текст удаляет
    r = await user_client.put(f"{API}/questions/{q1.id}/note", json={"text": "   "})
    assert r.json() == {"question_id": str(q1.id), "text": "", "updated_at": None}
    items = (await user_client.get(f"{API}/me/notes")).json()["items"]
    assert [i["question_id"] for i in items] == [str(q2.id)]


async def test_notes_are_private_and_hidden_questions_404(user_client, app, make_user, session):
    from tests.conftest import _login

    cat = await make_category(session)
    q = await make_question(session, cat)
    draft = await make_question(session, cat, published=False)
    await user_client.put(f"{API}/questions/{q.id}/note", json={"text": "моё"})

    other = await make_user()
    c2 = await _login(app, other.email)
    try:
        assert (await c2.get(f"{API}/me/notes")).json() == {"items": []}
    finally:
        await c2.aclose()

    r = await user_client.put(f"{API}/questions/{draft.id}/note", json={"text": "x"})
    assert r.status_code == 404
    r = await user_client.put(f"{API}/questions/{q.id}/note", json={"text": "x" * 2001})
    assert r.status_code == 422


# ==================== Серия ====================


def test_streak_counts_consecutive_days_and_survives_until_end_of_today():
    counts = {TODAY - timedelta(days=d): 1 for d in (1, 2, 3, 6, 7)}
    s = compute_streak(counts, TODAY, 10)
    # сегодня ещё не занимались — серия до вчера жива
    assert (s.streak, s.best_streak, s.active_today, s.today_count) == (3, 3, False, 0)

    counts[TODAY] = 4
    s = compute_streak(counts, TODAY, 10)
    assert (s.streak, s.best_streak, s.active_today, s.today_count) == (4, 4, True, 4)
    assert len(s.days) == 14 and s.days[-1].date == TODAY and s.days[-1].count == 4


def test_streak_breaks_after_a_missed_day():
    counts = {TODAY - timedelta(days=d): 2 for d in (2, 3, 4, 5, 6)}
    s = compute_streak(counts, TODAY, None)
    assert (s.streak, s.best_streak) == (0, 5)
    assert compute_streak({}, TODAY, None).streak == 0


async def test_streak_endpoint_counts_distinct_questions_by_moscow_day(user_client, session):
    cat = await make_category(session)
    q1, q2 = await make_question(session, cat), await make_question(session, cat)

    s = (await user_client.get(f"{API}/me/streak")).json()
    assert (s["daily_goal"], s["today_count"], s["streak"]) == (None, 0, 0)

    await mastery(user_client, q1.id, "failed")
    await mastery(user_client, q1.id, "passed")  # тот же вопрос повторно — всё ещё один
    await mastery(user_client, q2.id, "partial")
    r = await user_client.put(f"{API}/me/daily-goal", json={"daily_goal": 2})
    s = r.json()
    assert (s["daily_goal"], s["today_count"], s["streak"], s["active_today"]) == (2, 2, 1, True)
    assert (await user_client.get(f"{API}/me/streak")).json()["daily_goal"] == 2

    assert (
        await user_client.put(f"{API}/me/daily-goal", json={"daily_goal": 0})
    ).status_code == 422
    r = await user_client.put(f"{API}/me/daily-goal", json={"daily_goal": None})
    assert r.json()["daily_goal"] is None


async def test_moscow_day_boundary(session, make_user):
    """23:30 по Москве — тот же день; 00:30 следующего — уже следующий."""
    user = await make_user()
    cat = await make_category(session)
    q = await make_question(session, cat)
    late = datetime(2026, 12, 7, 23, 30, tzinfo=REVIEW_TZ)
    after_midnight = datetime(2026, 12, 8, 0, 30, tzinfo=REVIEW_TZ)
    for at in (late, after_midnight):
        session.add(
            QuestionAttempt(user_id=user.id, question_id=q.id, level="passed", created_at=at)
        )
    await session.commit()
    s = await get_streak(session, user.model, now=after_midnight + timedelta(hours=1))
    assert (s.streak, s.today_count) == (2, 1)


# ==================== История ====================


def test_ai_scores_attach_to_the_following_attempt_only():
    t0 = datetime(2026, 12, 1, 12, tzinfo=timezone.utc)
    attempts = [
        ("failed", t0),
        ("partial", t0 + timedelta(days=1)),
        ("passed", t0 + timedelta(days=3)),
    ]
    reviews = [
        (6, t0 + timedelta(days=1) - timedelta(seconds=20)),
        # проверка без оценки (та же оценка до срока) — не приписывается следующей
        (7, t0 + timedelta(days=2)),
        (8, t0 + timedelta(days=3) - timedelta(minutes=1)),
    ]
    items = attach_ai_scores(attempts, reviews)
    assert [(i.level, i.ai_score) for i in items] == [
        ("failed", None),
        ("partial", 6),
        ("passed", 8),
    ]


async def test_history_endpoint(user_client, session):
    cat = await make_category(session)
    q = await make_question(session, cat)
    assert (await user_client.get(f"{API}/questions/{q.id}/history")).json() == {"items": []}

    await mastery(user_client, q.id, "failed")
    session.add(
        AIReview(
            user_id=user_client.user.id, question_id=q.id, model="m", status="completed", score=8
        )
    )
    await session.commit()
    await mastery(user_client, q.id, "passed")
    # первую попытку отодвигаем в прошлое: проверка относится ко второй
    await session.execute(
        update(QuestionAttempt)
        .where(QuestionAttempt.level == "failed")
        .values(created_at=datetime.now(timezone.utc) - timedelta(days=1))
    )
    await session.commit()

    items = (await user_client.get(f"{API}/questions/{q.id}/history")).json()["items"]
    assert [(i["level"], i["ai_score"]) for i in items] == [("failed", None), ("passed", 8)]

    draft = await make_question(session, cat, published=False)
    assert (await user_client.get(f"{API}/questions/{draft.id}/history")).status_code == 404
