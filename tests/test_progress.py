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
        "partial_ids": [],
        "failed_ids": [],
        "due_ids": [],
        "favorite_ids": [],
        "done_links": [],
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
        "partial_ids": [],
        "failed_ids": [],
        "due_ids": [],
        "favorite_ids": [],
        "done_links": [],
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
    assert r.json() == {"question_id": str(q.id), "is_completed": True, "level": "passed"}
    r = await user_client.get(f"/api/v1/questions/{q.id}/is-favorited")
    assert r.json()["is_favorited"] is False
    assert (await user_client.get("/api/v1/questions/", params={"limit": 1000})).status_code == 200
    assert (await user_client.delete(f"/api/v1/questions/{q.id}/complete")).status_code == 200


async def mastery(client, qid, level):
    return await client.put(f"/api/v1/questions/{qid}/mastery", json={"level": level})


async def test_mastery_levels_land_in_progress_and_stats(user_client, session):
    cat = await make_category(session)
    q1, q2, q3, q4 = [await make_question(session, cat) for _ in range(4)]
    for q, level in ((q1, "passed"), (q2, "partial"), (q3, "failed")):
        r = await mastery(user_client, q.id, level)
        body = r.json()
        assert r.status_code == 200 and (body["question_id"], body["level"]) == (str(q.id), level)
        assert body["next_review_at"] is not None

    body = (await user_client.get("/api/v1/me/progress")).json()
    assert (body["completed_ids"], body["partial_ids"], body["failed_ids"]) == (
        [str(q1.id)],
        [str(q2.id)],
        [str(q3.id)],
    )
    stats = (await user_client.get("/api/v1/questions/completion/stats")).json()
    # «выполнено» и процент — только полный ответ
    assert (stats["total"], stats["total_completed"], stats["overall_percentage"]) == (4, 1, 25.0)
    assert (stats["total_partial"], stats["total_failed"]) == (1, 1)
    (by_cat,) = (await user_client.get("/api/v1/questions/completion/stats-by-category")).json()[
        "items"
    ]
    assert (by_cat["completed_count"], by_cat["partial_count"], by_cat["failed_count"]) == (1, 1, 1)

    done = await user_client.get("/api/v1/questions/", params={"is_completed": True})
    assert [i["id"] for i in done.json()["items"]] == [str(q1.id)]
    undone = await user_client.get("/api/v1/questions/", params={"is_completed": False})
    assert sorted(i["id"] for i in undone.json()["items"]) == sorted(
        str(q.id) for q in (q2, q3, q4)
    )
    check = (await user_client.get(f"/api/v1/questions/{q2.id}/is-completed")).json()
    assert (check["is_completed"], check["level"]) == (False, "partial")


async def test_mastery_can_change_and_be_cleared(user_client, session):
    cat = await make_category(session)
    q = await make_question(session, cat)
    assert (await mastery(user_client, q.id, "failed")).status_code == 200
    # старая кнопка «выполнено» поднимает уровень до passed, а не создаёт дубль
    assert (await user_client.post(f"/api/v1/questions/{q.id}/complete")).status_code == 200
    rows = (await session.execute(select(QuestionCompletion))).scalars().all()
    assert [r.level for r in rows] == ["passed"]

    assert (await mastery(user_client, q.id, None)).status_code == 200
    assert (await mastery(user_client, q.id, None)).status_code == 200  # идемпотентно
    session.expire_all()
    assert (await session.scalar(select(func.count(QuestionCompletion.id)))) == 0


async def test_mastery_validates_level_and_visibility(user_client, session):
    cat = await make_category(session)
    q = await make_question(session, cat)
    assert (await mastery(user_client, q.id, "maybe")).status_code == 422
    assert (await mastery(user_client, uuid4(), "passed")).status_code == 404
    q.is_published = False
    await session.commit()
    assert (await mastery(user_client, q.id, "partial")).status_code == 404


async def test_progress_filter_splits_by_mastery(user_client, session):
    cat = await make_category(session)
    passed, partial, failed, new = [await make_question(session, cat) for _ in range(4)]
    for q, level in ((passed, "passed"), (partial, "partial"), (failed, "failed")):
        assert (await mastery(user_client, q.id, level)).status_code == 200

    async def ids(progress):
        r = await user_client.get("/api/v1/questions/", params={"progress": progress})
        assert r.status_code == 200
        return {i["id"] for i in r.json()["items"]}

    assert await ids("new") == {str(new.id)}
    assert await ids("review") == {str(partial.id), str(failed.id)}
    assert await ids("passed") == {str(passed.id)}
    bad = await user_client.get("/api/v1/questions/", params={"progress": "nope"})
    assert bad.status_code == 422
