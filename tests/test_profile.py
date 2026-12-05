"""Профиль: аналитика занятий, загрузка фото, расширенный отзыв."""

from datetime import datetime, timedelta

import pytest
from sqlalchemy import select

from app.db.models.ai_review import AIReview
from app.db.models.auth import AVATAR_MAX_BYTES, Feedback, UserAvatar
from app.db.models.question_utils import QuestionAttempt
from app.routers.users import feedback_email_body, feedback_subject
from app.services.avatar import sniff_image
from app.services.spaced_repetition import REVIEW_TZ
from app.services.study import ACTIVITY_DAYS, get_activity
from tests.conftest import _login
from tests.factories import make_category, make_question
from tests.test_feedback_email import FakeSMTP

API = "/api/v1"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
WEBP = b"RIFF\x00\x00\x00\x00WEBPVP8 " + b"\x00" * 64


# ==================== Аналитика ====================


async def test_activity_counts_levels_per_moscow_day_and_totals(session, make_user):
    user = await make_user()
    cat = await make_category(session)
    q1, q2, q3 = [await make_question(session, cat) for _ in range(3)]
    now = datetime(2026, 12, 8, 12, 0, tzinfo=REVIEW_TZ)
    yesterday = now - timedelta(days=1)
    old = now - timedelta(days=ACTIVITY_DAYS + 10)  # за окном: только в итогах
    rows = [
        (q1, "failed", yesterday),
        (q1, "passed", now),
        (q2, "partial", now),
        (q2, "partial", now + timedelta(minutes=5)),  # повтор того же вопроса — один
        (q3, "passed", old),
    ]
    for q, level, at in rows:
        session.add(QuestionAttempt(user_id=user.id, question_id=q.id, level=level, created_at=at))
    for score in (6, 9):
        session.add(
            AIReview(
                user_id=user.id,
                question_id=q1.id,
                kind="answer",
                model="m",
                status="completed",
                score=score,
            )
        )
    session.add(
        AIReview(user_id=user.id, question_id=q1.id, kind="answer", model="m", status="failed")
    )
    await session.commit()

    a = await get_activity(session, user.model, now=now)
    assert len(a.days) == ACTIVITY_DAYS
    assert a.days[-1].date == now.date() and a.days[0].date == now.date() - timedelta(days=181)
    today, prev = a.days[-1], a.days[-2]
    assert (today.count, today.passed, today.partial, today.failed) == (2, 1, 1, 0)
    assert (prev.count, prev.failed) == (1, 1)
    assert sum(d.count for d in a.days) == 3
    assert (a.total_attempts, a.rated_questions, a.active_days) == (5, 3, 3)
    assert (a.ai_reviews, a.ai_avg_score) == (2, 7.5)


async def test_activity_endpoint_empty_user(user_client):
    r = await user_client.get(f"{API}/me/activity")
    assert r.status_code == 200, r.text
    body = r.json()
    assert len(body["days"]) == ACTIVITY_DAYS
    assert (body["total_attempts"], body["ai_reviews"], body["ai_avg_score"]) == (0, 0, None)
    assert body["member_since"]


async def test_activity_requires_auth(client):
    assert (await client.get(f"{API}/me/activity")).status_code == 401


# ==================== Фото профиля ====================


def test_sniff_image_by_signature():
    assert sniff_image(b"\xff\xd8\xff\xe0rest") == "image/jpeg"
    assert sniff_image(PNG) == "image/png"
    assert sniff_image(WEBP) == "image/webp"
    assert sniff_image(b"<svg xmlns='http://www.w3.org/2000/svg'/>") is None
    assert sniff_image(b"RIFF\x00\x00\x00\x00WAVE") is None


async def test_avatar_upload_serve_replace_delete(user_client, session):
    r = await user_client.put(
        f"{API}/auth/me/avatar", files={"file": ("a.png", PNG, "application/octet-stream")}
    )
    assert r.status_code == 200, r.text
    url = r.json()["avatar_url"]
    assert url.startswith(f"{API}/users/{user_client.user.id}/avatar?v=")
    assert (await user_client.get(f"{API}/auth/me")).json()["avatar_url"] == url

    img = await user_client.get(url)
    assert img.status_code == 200
    assert img.headers["content-type"] == "image/png"  # по содержимому, не по заголовку клиента
    assert img.content == PNG
    assert "immutable" in img.headers["cache-control"]
    assert img.headers["x-content-type-options"] == "nosniff"

    # замена — та же строка
    r = await user_client.put(
        f"{API}/auth/me/avatar", files={"file": ("a.webp", WEBP, "image/webp")}
    )
    assert r.status_code == 200
    assert (await session.execute(select(UserAvatar))).scalars().all()[
        0
    ].content_type == "image/webp"

    r = await user_client.delete(f"{API}/auth/me/avatar")
    assert r.status_code == 200 and r.json()["avatar_url"] is None
    assert (await user_client.get(url)).status_code == 404
    assert (await session.execute(select(UserAvatar))).scalars().all() == []


@pytest.mark.parametrize(
    ("payload", "status"),
    [
        (b"", 400),
        (b"<svg onload=alert(1)>", 400),
        (b"\xff\xd8\xff" + b"\x00" * AVATAR_MAX_BYTES, 400),
    ],
)
async def test_avatar_rejects_bad_files(user_client, payload, status):
    r = await user_client.put(
        f"{API}/auth/me/avatar", files={"file": ("x.jpg", payload, "image/jpeg")}
    )
    assert r.status_code == status, r.text
    assert (await user_client.get(f"{API}/auth/me")).json()["avatar_url"] is None


async def test_avatar_of_other_user_is_admin_only(user_client, admin_client, app, make_user):
    await user_client.put(f"{API}/auth/me/avatar", files={"file": ("a.png", PNG, "image/png")})
    url = f"{API}/users/{user_client.user.id}/avatar"
    other = await make_user()
    c2 = await _login(app, other.email)
    try:
        assert (await c2.get(url)).status_code == 403
    finally:
        await c2.aclose()
    assert (await admin_client.get(url)).status_code == 200


async def test_avatar_requires_auth(client):
    r = await client.put(f"{API}/auth/me/avatar", files={"file": ("a.png", PNG, "image/png")})
    assert r.status_code == 401


# ==================== Отзыв ====================


def test_feedback_subject_from_message():
    assert feedback_subject("  Коротко  ") == "Коротко"
    assert feedback_subject("") == "Без темы"
    long = "Очень хочется видеть больше вопросов по системному дизайну, особенно про очереди"
    s = feedback_subject(long)
    assert s.endswith("…") and len(s) <= 61 and long.startswith(s[:-1])


def test_feedback_email_body_adds_context():
    assert feedback_email_body("Текст", None, None) == "Текст"
    assert (
        feedback_email_body("Текст", 4, "/profile")
        == "Текст\n\n— Оценка сервиса: 4/5 · Страница: /profile"
    )


async def test_feedback_without_subject_with_rating_and_page(user_client, session, monkeypatch):
    FakeSMTP.sent = []
    monkeypatch.setattr("app.services.feedback.aiosmtplib.SMTP", FakeSMTP)
    r = await user_client.post(
        f"{API}/users/feedback",
        data={
            "feedback_type": "content",
            "message": "В ответе про GIL опечатка",
            "rating": "5",
            "page": "/questions/gil",
        },
    )
    assert r.status_code == 202, r.text
    row = (await session.execute(select(Feedback))).scalar_one()
    assert (row.feedback_type, row.subject, row.rating, row.page) == (
        "content",
        "В ответе про GIL опечатка",
        5,
        "/questions/gil",
    )


@pytest.mark.parametrize("rating", ["0", "6", "x"])
async def test_feedback_rating_range(user_client, monkeypatch, rating):
    monkeypatch.setattr("app.services.feedback.aiosmtplib.SMTP", FakeSMTP)
    r = await user_client.post(
        f"{API}/users/feedback", data={"feedback_type": "general", "message": "m", "rating": rating}
    )
    assert r.status_code == 422
