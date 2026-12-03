"""T2.4: GET /questions/by-slug/{slug}, position, next/prev."""

import pytest
from sqlalchemy import select

from app.content.importer import apply_content
from app.content.loader import load_content, question_positions
from app.db.models.question import Answer, Question
from tests.factories import make_category, make_company, make_question
from tests.test_content_import import make_catalog, write


async def _chain(session, n=4, **kw):
    cat = await make_category(session)
    qs = []
    for i in range(n):
        qs.append(await make_question(session, cat, f"Chain {i}", position=i + 1, **kw))
    return cat, qs


async def test_by_slug_returns_question_answers_category_and_neighbors(user_client, session):
    cat, qs = await _chain(session)
    co = await make_company(session)
    from app.db.models.question import QuestionCompany

    session.add(QuestionCompany(question_id=qs[1].id, company_id=co.id))
    session.add(Answer(question_id=qs[1].id, content=[], is_published=True))
    session.add(Answer(question_id=qs[1].id, content=[], is_published=False))
    await session.commit()

    r = await user_client.get(f"/api/v1/questions/by-slug/{qs[1].slug}")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["id"] == str(qs[1].id)
    assert body["content"]
    assert body["category"] == {"id": str(cat.id), "name": cat.name, "slug": cat.slug}
    assert len(body["answers"]) == 1  # черновой ответ скрыт от пользователя
    assert [c["id"] for c in body["companies"]] == [str(co.id)]
    assert (body["prev_id"], body["next_id"]) == (str(qs[0].id), str(qs[2].id))
    assert (body["prev_slug"], body["next_slug"]) == (qs[0].slug, qs[2].slug)

    first = (await user_client.get(f"/api/v1/questions/by-slug/{qs[0].slug}")).json()
    last = (await user_client.get(f"/api/v1/questions/by-slug/{qs[-1].slug}")).json()
    assert first["prev_id"] is None and first["next_id"] == str(qs[1].id)
    assert last["next_id"] is None and last["prev_id"] == str(qs[-2].id)


async def test_neighbors_stay_inside_category_and_skip_drafts_for_users(
    user_client, admin_client, session
):
    cat, qs = await _chain(session, 3)
    other = await make_category(session)
    await make_question(session, other, "Other cat", position=2)
    qs[1].is_published = False
    await session.commit()

    r = (await user_client.get(f"/api/v1/questions/by-slug/{qs[0].slug}")).json()
    assert r["next_id"] == str(qs[2].id)  # черновик пропущен
    r = (await admin_client.get(f"/api/v1/questions/by-slug/{qs[0].slug}")).json()
    assert r["next_id"] == str(qs[1].id)


async def test_equal_positions_are_ordered_by_id_deterministically(user_client, session):
    cat = await make_category(session)
    made = [await make_question(session, cat, f"Same pos {i}", position=5) for i in range(3)]
    ordered = sorted(made, key=lambda q: q.id)
    r = (await user_client.get(f"/api/v1/questions/by-slug/{ordered[1].slug}")).json()
    assert (r["prev_id"], r["next_id"]) == (str(ordered[0].id), str(ordered[2].id))


async def test_list_sorted_by_position_matches_neighbors_order(user_client, session):
    """Навигатор темы на странице вопроса берёт список в том же порядке, что и prev/next."""
    cat = await make_category(session)
    made = [
        await make_question(session, cat, f"Pos {i}", position=p)
        for i, p in enumerate([3, 1, 2, 1])
    ]
    expected = [q.slug for q in sorted(made, key=lambda q: (q.position, q.id))]
    r = await user_client.get(
        "/api/v1/questions/",
        params={"category_id": str(cat.id), "sort_by": "position", "sort_dir": "asc"},
    )
    assert r.status_code == 200, r.text
    assert [q["slug"] for q in r.json()["items"]] == expected
    for prev, cur in zip(expected, expected[1:], strict=False):
        body = (await user_client.get(f"/api/v1/questions/by-slug/{cur}")).json()
        assert body["prev_slug"] == prev


async def test_by_slug_hides_drafts_and_unknown(user_client, admin_client, session):
    cat = await make_category(session)
    draft = await make_question(session, cat, published=False)
    assert (await user_client.get(f"/api/v1/questions/by-slug/{draft.slug}")).status_code == 404
    assert (await user_client.get("/api/v1/questions/by-slug/nope")).status_code == 404
    assert (await admin_client.get(f"/api/v1/questions/by-slug/{draft.slug}")).status_code == 200


async def test_by_slug_sql_budget_and_no_password_column(user_client, session, count_queries):
    cat, qs = await _chain(session)
    await make_company(session)
    with count_queries() as statements:
        r = await user_client.get(f"/api/v1/questions/by-slug/{qs[1].slug}")
    assert r.status_code == 200
    # auth(1) + вопрос с категорией, ответы, компании, соседи
    assert len(statements) <= 6, statements
    assert not [s for s in statements if "users.password" in s and "FROM questions" in s]


async def test_by_id_endpoint_is_kept(user_client, session):
    cat, qs = await _chain(session, 1)
    r = await user_client.get(f"/api/v1/questions/{qs[0].id}")
    assert r.status_code == 200 and r.json()["slug"] == qs[0].slug


async def test_admin_created_question_goes_to_the_end_of_its_category(admin_client, session):
    cat, qs = await _chain(session, 2)
    r = await admin_client.post(
        "/api/v1/questions/",
        json={
            "title": "Brand new",
            "slug": "brand-new",
            "content": [{"type": "paragraph", "data": {"text": "x"}}],
            "difficulty": "easy",
            "category_id": str(cat.id),
            "is_published": True,
        },
    )
    assert r.status_code == 200, r.text
    new = await session.scalar(select(Question).where(Question.slug == "brand-new"))
    assert new.position == 3


# ---------------------------------------------------------------- позиции из контента


def _catalog_with_three(tmp_path):
    make_catalog(tmp_path)
    for slug in ("zeta", "alpha"):
        write(
            tmp_path,
            f"questions/python/{slug}.yaml",
            f"""\
            slug: {slug}
            title: Вопрос про {slug} достаточно длинный
            category: python
            difficulty: easy
            question:
              - p: Объясните тему подробно.
            answer:
              - p: "{"Развёрнутое объяснение механизма и его границ применимости. " * 14}"
              - h: Детали
              - p: "| Было | Стало |\\n|---|---|\\n| 1 | 2 |"
            """,
        )
    return load_content(tmp_path)


def test_positions_follow_roadmap_then_slug(tmp_path):
    content = _catalog_with_three(tmp_path)
    assert content.errors == []
    # роадмап: gil, decorators; вне роадмапа: alpha, zeta (по slug)
    assert question_positions(content) == {"gil": 1, "decorators": 2, "alpha": 3, "zeta": 4}


async def test_import_sets_positions_and_is_stable_on_reimport(engine, session, tmp_path):
    content = _catalog_with_three(tmp_path)
    stats = await apply_content(content)
    assert stats["reordered"] == 4
    rows = dict((await session.execute(select(Question.slug, Question.position))).all())
    assert rows == {"gil": 1, "decorators": 2, "alpha": 3, "zeta": 4}

    again = await apply_content(content)
    assert again["changed"] == 0 and again["reordered"] == 0

    # новый вопрос в конце списка не двигает остальные
    write(
        tmp_path,
        "questions/python/omega.yaml",
        """\
        slug: omega
        title: Вопрос про omega достаточно длинный
        category: python
        difficulty: easy
        question:
          - p: Объясните тему подробно.
        answer:
          - p: "%s"
          - h: Детали
          - p: "| Было | Стало |\\n|---|---|\\n| 1 | 2 |"
        """
        % ("Развёрнутое объяснение механизма и его границ применимости. " * 14),
    )
    third = await apply_content(load_content(tmp_path))
    session.expire_all()
    rows = dict((await session.execute(select(Question.slug, Question.position))).all())
    assert rows["omega"] == 4 and rows["zeta"] == 5 and rows["gil"] == 1
    assert third["reordered"] == 2  # omega (новый) и zeta (сдвинулся)


@pytest.mark.parametrize("path", ["/api/v1/questions/by-slug/x"])
async def test_by_slug_requires_auth(client, path):
    assert (await client.get(path)).status_code == 401
