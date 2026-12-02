"""T2.3: /me/progress и идемпотентные complete/favorite."""

import asyncio
from uuid import uuid4

from sqlalchemy import func, select

from app.db.models.question_utils import QuestionCompletion, QuestionFavorite
from tests.factories import make_category, make_question


async def test_progress_lists_completed_and_favorite_ids(user_client, session):
    cat = await make_category(session)
    q1 = await make_question(session, cat)
    q2 = await make_question(session, cat)
    q3 = await make_question(session, cat)
    assert (await user_client.post(f"/api/v1/questions/{q1.id}/complete")).status_code == 200
    assert (await user_client.post(f"/api/v1/questions/{q2.id}/favorite")).status_code == 200
    assert (await user_client.post(f"/api/v1/questions/{q3.id}/complete")).status_code == 200
    assert (await user_client.post(f"/api/v1/questions/{q3.id}/favorite")).status_code == 200

    r = await user_client.get("/api/v1/me/progress")
    assert r.status_code == 200, r.text
    body = r.json()
    assert sorted(body["completed_ids"]) == sorted([str(q1.id), str(q3.id)])
    assert sorted(body["favorite_ids"]) == sorted([str(q2.id), str(q3.id)])


async def test_progress_is_per_user_and_empty_by_default(user_client, admin_client, session):
    cat = await make_category(session)
    q = await make_question(session, cat)
    await admin_client.post(f"/api/v1/questions/{q.id}/complete")
    assert (await user_client.get("/api/v1/me/progress")).json() == {
        "completed_ids": [],
        "favorite_ids": [],
    }


async def test_progress_hides_questions_that_became_invisible(user_client, session):
    cat = await make_category(session)
    q = await make_question(session, cat)
    await user_client.post(f"/api/v1/questions/{q.id}/complete")
    await user_client.post(f"/api/v1/questions/{q.id}/favorite")
    q.is_published = False
    await session.commit()
    assert (await user_client.get("/api/v1/me/progress")).json() == {
        "completed_ids": [],
        "favorite_ids": [],
    }


async def test_progress_requires_auth(client):
    assert (await client.get("/api/v1/me/progress")).status_code == 401


async def test_mark_and_favorite_are_idempotent(user_client, session):
    cat = await make_category(session)
    q = await make_question(session, cat)
    for _ in range(3):
        assert (await user_client.post(f"/api/v1/questions/{q.id}/complete")).status_code == 200
        assert (await user_client.post(f"/api/v1/questions/{q.id}/favorite")).status_code == 200
    assert await session.scalar(select(func.count()).select_from(QuestionCompletion)) == 1
    assert await session.scalar(select(func.count()).select_from(QuestionFavorite)) == 1


async def test_parallel_requests_never_500(user_client, session):
    cat = await make_category(session)
    q = await make_question(session, cat)
    responses = await asyncio.gather(
        *[user_client.post(f"/api/v1/questions/{q.id}/complete") for _ in range(8)],
        *[user_client.post(f"/api/v1/questions/{q.id}/favorite") for _ in range(8)],
    )
    assert [r.status_code for r in responses] == [200] * 16
    assert await session.scalar(select(func.count()).select_from(QuestionCompletion)) == 1
    assert await session.scalar(select(func.count()).select_from(QuestionFavorite)) == 1


async def test_invisible_or_missing_question_is_404(user_client, admin_client, session):
    cat = await make_category(session)
    draft = await make_question(session, cat, published=False)
    for action in ("complete", "favorite"):
        assert (await user_client.post(f"/api/v1/questions/{draft.id}/{action}")).status_code == 404
        assert (await user_client.post(f"/api/v1/questions/{uuid4()}/{action}")).status_code == 404
    # админ видит черновики
    assert (await admin_client.post(f"/api/v1/questions/{draft.id}/complete")).status_code == 200
    assert await session.scalar(select(func.count()).select_from(QuestionCompletion)) == 1


async def test_legacy_endpoints_still_work(user_client, session):
    cat = await make_category(session)
    q = await make_question(session, cat)
    await user_client.post(f"/api/v1/questions/{q.id}/complete")
    r = await user_client.get(f"/api/v1/questions/{q.id}/is-completed")
    assert r.json() == {"question_id": str(q.id), "is_completed": True}
    r = await user_client.get(f"/api/v1/questions/{q.id}/is-favorited")
    assert r.json()["is_favorited"] is False
    assert (await user_client.get("/api/v1/questions/", params={"limit": 1000})).status_code == 200
    assert (await user_client.delete(f"/api/v1/questions/{q.id}/complete")).status_code == 200
