"""T2.5: единое выражение «видимый вопрос» в агрегатах прогресса, процент <= 100."""

from sqlalchemy import inspect as sa_inspect
from sqlalchemy.orm import RelationshipProperty

from tests.factories import make_category, make_question


async def test_percentage_never_exceeds_100_when_question_gets_unpublished(user_client, session):
    cat = await make_category(session)
    q1 = await make_question(session, cat, difficulty="easy")
    q2 = await make_question(session, cat, difficulty="hard")
    for q in (q1, q2):
        assert (await user_client.post(f"/api/v1/questions/{q.id}/complete")).status_code == 200
    q2.is_published = False  # выполненный вопрос стал невидимым
    await session.commit()

    stats = (await user_client.get("/api/v1/questions/completion/stats")).json()
    assert stats["total"] == 1 and stats["total_completed"] == 1
    assert stats["hard_completed"] == 0 and stats["total_hard"] == 0
    assert stats["overall_percentage"] == 100.0

    by_cat = (await user_client.get("/api/v1/questions/completion/stats-by-category")).json()
    (item,) = by_cat["items"]
    assert (item["completed_count"], item["total_count"], item["percentage"]) == (1, 1, 100.0)


async def test_stats_use_the_same_visibility_for_numerator_and_denominator(
    user_client, admin_client, session
):
    cat = await make_category(session)
    published = await make_question(session, cat)
    draft = await make_question(session, cat, published=False)
    await admin_client.post(f"/api/v1/questions/{published.id}/complete")
    await admin_client.post(f"/api/v1/questions/{draft.id}/complete")

    admin = (await admin_client.get("/api/v1/questions/completion/stats")).json()
    assert (admin["total"], admin["total_completed"], admin["overall_percentage"]) == (2, 2, 100.0)
    user = (await user_client.get("/api/v1/questions/completion/stats")).json()
    assert (user["total"], user["total_completed"], user["overall_percentage"]) == (1, 0, 0.0)


async def test_empty_catalog_stats_are_zero(user_client):
    stats = (await user_client.get("/api/v1/questions/completion/stats")).json()
    assert stats["total"] == 0 and stats["overall_percentage"] == 0.0
    assert (await user_client.get("/api/v1/questions/completion/stats-by-category")).json() == {
        "items": []
    }


async def test_is_completed_false_uses_not_exists_not_not_in(user_client, session, count_queries):
    cat = await make_category(session)
    done = await make_question(session, cat, "Done one")
    todo = await make_question(session, cat, "Todo one")
    await user_client.post(f"/api/v1/questions/{done.id}/complete")
    with count_queries() as statements:
        r = await user_client.get("/api/v1/questions/", params={"is_completed": "false"})
    assert [i["id"] for i in r.json()["items"]] == [str(todo.id)]
    joined = " ".join(statements).upper()
    assert "NOT IN" not in joined
    assert "EXISTS" in joined


def test_all_relationships_are_lazy_raise():
    """Любая незагруженная связь падает сразу, а не превращается в скрытый N+1."""
    import app.db.models  # noqa: F401
    from app.db.models.base import Base

    offenders = [
        f"{mapper.class_.__name__}.{rel.key}={rel.lazy}"
        for mapper in Base.registry.mappers
        for rel in sa_inspect(mapper.class_).relationships
        if isinstance(rel, RelationshipProperty) and rel.lazy != "raise"
    ]
    assert offenders == []
