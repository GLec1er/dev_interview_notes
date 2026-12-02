"""T2.5: бюджеты SQL-запросов (нет N+1) и отсутствие users.password вне входа."""

from tests.factories import make_category, make_company, make_question

AUTH = 1  # запрос текущего пользователя по токену


async def _seed(session, n=6):
    """Несколько категорий, компаний, вопросов с ответами: N+1 проявился бы линейным ростом."""
    cats = [await make_category(session) for _ in range(3)]
    cos = [await make_company(session) for _ in range(3)]
    questions = []
    for i in range(n):
        questions.append(
            await make_question(
                session,
                cats[i % 3],
                f"Budget question {i}",
                companies=cos[: (i % 3) + 1],
                answers=2,
                position=i,
            )
        )
    return cats, cos, questions


def _no_password(statements):
    return [s for s in statements if "users.password" in s]


async def test_question_list_budget(user_client, session, count_queries):
    await _seed(session)
    with count_queries() as small:
        assert (await user_client.get("/api/v1/questions/", params={"limit": 2})).status_code == 200
    with count_queries() as large:
        r = await user_client.get("/api/v1/questions/", params={"limit": 100})
    assert len(r.json()["items"]) == 6
    # страница + компании страницы + фасеты; число запросов не зависит от размера страницы
    assert len(small) == len(large) == 3 + AUTH, large
    assert not _no_password(large)


async def test_question_list_with_content_budget(user_client, session, count_queries):
    await _seed(session)
    with count_queries() as statements:
        r = await user_client.get("/api/v1/questions/", params={"include": "content"})
    assert r.status_code == 200
    assert len(statements) == 3 + AUTH


async def test_company_questions_budget(user_client, session, count_queries):
    _, cos, _ = await _seed(session)
    with count_queries() as statements:
        r = await user_client.get(f"/api/v1/companies/{cos[0].id}/questions")
    assert r.status_code == 200 and r.json()["total"] == 6
    # компания, страница, компании страницы
    assert len(statements) <= 3 + AUTH, statements


async def test_question_detail_budget(user_client, session, count_queries):
    _, _, questions = await _seed(session)
    with count_queries() as by_id:
        assert (await user_client.get(f"/api/v1/questions/{questions[1].id}")).status_code == 200
    with count_queries() as by_slug:
        r = await user_client.get(f"/api/v1/questions/by-slug/{questions[1].slug}")
    assert r.status_code == 200 and len(r.json()["answers"]) == 2
    # вопрос+категория, ответы, компании (+ соседи у by-slug)
    assert len(by_id) <= 3 + AUTH, by_id
    assert len(by_slug) <= 4 + AUTH, by_slug
    assert not _no_password(by_id + by_slug)


async def test_favorites_budget(user_client, session, count_queries):
    _, _, questions = await _seed(session)
    for q in questions:
        await user_client.post(f"/api/v1/questions/{q.id}/favorite")
    with count_queries() as statements:
        r = await user_client.get("/api/v1/questions/favorites/list")
    assert r.status_code == 200 and r.json()["total"] == 6
    assert len(statements) == 1 + AUTH, statements
    assert not _no_password(statements)


async def test_progress_budget(user_client, session, count_queries):
    _, _, questions = await _seed(session)
    for q in questions:
        await user_client.post(f"/api/v1/questions/{q.id}/complete")
        await user_client.post(f"/api/v1/questions/{q.id}/favorite")
    with count_queries() as statements:
        r = await user_client.get("/api/v1/me/progress")
    assert len(r.json()["completed_ids"]) == 6
    assert len(statements) == 1 + AUTH, statements


async def test_stats_budget(user_client, session, count_queries):
    _, _, questions = await _seed(session)
    await user_client.post(f"/api/v1/questions/{questions[0].id}/complete")
    with count_queries() as stats:
        r = await user_client.get("/api/v1/questions/completion/stats")
    assert r.status_code == 200 and r.json()["total_completed"] == 1
    with count_queries() as by_category:
        r = await user_client.get("/api/v1/questions/completion/stats-by-category")
    assert len(r.json()["items"]) == 3
    assert len(stats) == 1 + AUTH, stats
    assert len(by_category) == 1 + AUTH, by_category
    assert not _no_password(stats + by_category)


async def test_categories_list_counts_in_one_query(user_client, session, count_queries):
    await _seed(session)
    with count_queries() as statements:
        r = await user_client.get("/api/v1/questions/categories/")
    assert r.status_code == 200
    counts = {c["id"]: c["question_count"] for c in r.json()["items"]}
    assert sorted(counts.values()) == [2, 2, 2]
    # пользователь, count, страница, счётчики вопросов — не по запросу на категорию
    assert len(statements) <= 4 + AUTH, statements


async def test_users_password_is_selected_only_on_login(
    client, make_user, count_queries, admin_client
):
    u = await make_user()
    with count_queries() as statements:
        r = await client.post("/api/v1/auth/login", json={"email": u.email, "password": u.password})
    assert r.status_code == 200
    assert len([s for s in statements if "users.password" in s]) == 1

    with count_queries() as statements:
        assert (await admin_client.get("/api/v1/users/")).status_code == 200
        assert (await admin_client.get("/api/v1/auth/me")).status_code == 200
    assert not _no_password(statements)
