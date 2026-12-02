"""T2.1: списки вопросов — лёгкая проекция без content и answers."""

from tests.factories import make_category, make_company, make_question


async def test_list_items_have_no_content_or_answers(user_client, session):
    cat = await make_category(session)
    co = await make_company(session)
    await make_question(session, cat, "Alpha question", companies=[co], answers=2)

    r = await user_client.get("/api/v1/questions/")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["total"] == 1
    item = body["items"][0]
    assert "content" not in item
    assert "answers" not in item
    assert item["category"]["id"] == str(cat.id)
    assert [c["id"] for c in item["companies"]] == [str(co.id)]
    assert item["company_id"] == str(co.id)


async def test_include_content_adds_blocks_but_not_answers(user_client, session):
    cat = await make_category(session)
    await make_question(session, cat, "Alpha question", answers=1)

    r = await user_client.get("/api/v1/questions/", params={"include": "content"})
    assert r.status_code == 200, r.text
    item = r.json()["items"][0]
    assert item["content"][0]["type"] == "paragraph"
    assert "answers" not in item

    assert (
        await user_client.get("/api/v1/questions/", params={"include": "bogus"})
    ).status_code == 422


async def test_company_questions_are_light_too(user_client, session):
    cat = await make_category(session)
    co = await make_company(session)
    await make_question(session, cat, "Alpha question", companies=[co], answers=1)
    await make_question(session, cat, "Draft question", companies=[co], published=False)

    r = await user_client.get(f"/api/v1/companies/{co.id}/questions")
    assert r.status_code == 200, r.text
    body = r.json()
    assert [i["title"] for i in body["items"]] == ["Alpha question"]
    assert body["total"] == 1
    assert "content" not in body["items"][0] and "answers" not in body["items"][0]

    r = await user_client.get(f"/api/v1/companies/{co.id}/questions", params={"include": "content"})
    assert r.json()["items"][0]["content"]


async def test_pagination_total_and_stable_order(user_client, session):
    cat = await make_category(session)
    for i in range(5):
        await make_question(session, cat, f"Question number {i}")

    p1 = (await user_client.get("/api/v1/questions/", params={"limit": 2, "page_number": 1})).json()
    p3 = (await user_client.get("/api/v1/questions/", params={"limit": 2, "page_number": 3})).json()
    p9 = (await user_client.get("/api/v1/questions/", params={"limit": 2, "page_number": 9})).json()
    assert p1["total"] == 5 and p3["total"] == 5
    assert len(p1["items"]) == 2 and len(p3["items"]) == 1
    # страница за последней: список пуст, но total настоящий
    assert p9["items"] == [] and p9["total"] == 5


async def test_filters_still_work(user_client, session):
    cat1 = await make_category(session)
    cat2 = await make_category(session)
    co = await make_company(session)
    a = await make_question(session, cat1, "Easy one", difficulty="easy", companies=[co])
    b = await make_question(session, cat2, "Hard one", difficulty="hard")

    def ids(r):
        return {i["id"] for i in r.json()["items"]}

    get = user_client.get
    assert ids(await get("/api/v1/questions/", params={"difficulty": "hard"})) == {str(b.id)}
    assert ids(await get("/api/v1/questions/", params={"category_id": str(cat1.id)})) == {str(a.id)}
    assert ids(await get("/api/v1/questions/", params={"company_id": str(co.id)})) == {str(a.id)}

    assert (await user_client.post(f"/api/v1/questions/{a.id}/complete")).status_code == 200
    assert ids(await get("/api/v1/questions/", params={"is_completed": "true"})) == {str(a.id)}
    assert ids(await get("/api/v1/questions/", params={"is_completed": "false"})) == {str(b.id)}
