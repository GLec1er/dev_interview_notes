"""Админские операции над пользователями и CRUD контента (T1.2)."""

from uuid import uuid4

API = "/api/v1"
BLOCK = [{"type": "paragraph", "text": "hello"}]


async def new_category(c, slug="python"):
    r = await c.post(f"{API}/questions/categories/", json={"name": slug.title(), "slug": slug})
    assert r.status_code in (200, 201), r.text
    return r.json()


async def new_question(c, category_id, slug="q1", published=True):
    r = await c.post(
        f"{API}/questions/",
        json={
            "title": f"Title {slug}",
            "slug": slug,
            "content": BLOCK,
            "difficulty": "easy",
            "is_published": published,
            "category_id": category_id,
        },
    )
    assert r.status_code in (200, 201), r.text
    return r.json()


# ---------------------------------------------------------------- users (admin)
async def test_admin_lists_and_reads_users(admin_client, make_user):
    other = await make_user()
    r = await admin_client.get(f"{API}/users/")
    assert r.status_code == 200
    assert r.json()["total"] >= 2
    one = await admin_client.get(f"{API}/users/{other.id}")
    assert one.status_code == 200
    assert one.json()["email"] == other.email


async def test_admin_user_listing_has_no_password_field(admin_client):
    r = await admin_client.get(f"{API}/users/")
    assert "password" not in r.text.lower().replace("password_reset", "")


async def test_admin_patches_user(admin_client, make_user):
    other = await make_user()
    r = await admin_client.patch(f"{API}/users/{other.id}", json={"is_active": False})
    assert r.status_code == 200, r.text
    assert r.json()["is_active"] is False


async def test_admin_deletes_user(admin_client, make_user):
    other = await make_user()
    r = await admin_client.delete(f"{API}/users/{other.id}")
    assert r.status_code in (200, 204), r.text
    assert (await admin_client.get(f"{API}/users/{other.id}")).status_code == 404


async def test_user_cannot_touch_other_users(user_client, make_user):
    other = await make_user()
    assert (await user_client.get(f"{API}/users/{other.id}")).status_code == 403
    assert (
        await user_client.patch(f"{API}/users/{other.id}", json={"is_active": False})
    ).status_code == 403
    assert (await user_client.delete(f"{API}/users/{other.id}")).status_code == 403


# ---------------------------------------------------------------- categories
async def test_category_crud(admin_client, user_client):
    cat = await new_category(admin_client)
    listing = await user_client.get(f"{API}/questions/categories/")
    assert listing.status_code == 200
    assert any(c["slug"] == "python" for c in listing.json()["items"])
    r = await admin_client.put(
        f"{API}/questions/categories/{cat['id']}", json={"name": "Renamed", "slug": "python"}
    )
    assert r.status_code == 200, r.text
    got = await user_client.get(f"{API}/questions/categories/{cat['id']}")
    assert got.json()["name"] == "Renamed"
    assert (await admin_client.delete(f"{API}/questions/categories/{cat['id']}")).status_code in (
        200,
        204,
    )


async def test_regular_user_cannot_create_category(user_client):
    r = await user_client.post(f"{API}/questions/categories/", json={"name": "X", "slug": "x"})
    assert r.status_code == 403


async def test_category_with_question_cannot_be_deleted(admin_client):
    cat = await new_category(admin_client)
    await new_question(admin_client, cat["id"])
    r = await admin_client.delete(f"{API}/questions/categories/{cat['id']}")
    assert r.status_code == 409


# ---------------------------------------------------------------- questions / answers
async def test_question_lifecycle_and_visibility(admin_client, user_client):
    cat = await new_category(admin_client)
    pub = await new_question(admin_client, cat["id"], "pub", True)
    draft = await new_question(admin_client, cat["id"], "draft", False)
    listing = await user_client.get(f"{API}/questions/")
    slugs = {q["slug"] for q in listing.json()["items"]}
    assert "pub" in slugs and "draft" not in slugs
    assert (await user_client.get(f"{API}/questions/{pub['id']}")).status_code == 200
    assert (await user_client.get(f"{API}/questions/{draft['id']}")).status_code == 404
    assert (await admin_client.get(f"{API}/questions/{draft['id']}")).status_code == 200


async def test_question_update_and_delete(admin_client):
    cat = await new_category(admin_client)
    q = await new_question(admin_client, cat["id"])
    r = await admin_client.put(
        f"{API}/questions/{q['id']}",
        json={
            "title": "Changed title",
            "slug": "q1",
            "content": BLOCK,
            "difficulty": "easy",
            "category_id": cat["id"],
        },
    )
    assert r.status_code == 200, r.text
    assert (await admin_client.get(f"{API}/questions/{q['id']}")).json()["title"] == "Changed title"
    assert (await admin_client.delete(f"{API}/questions/{q['id']}")).status_code in (200, 204)
    assert (await admin_client.get(f"{API}/questions/{q['id']}")).status_code == 404


async def test_question_pagination_and_search(admin_client):
    cat = await new_category(admin_client)
    for i in range(5):
        await new_question(admin_client, cat["id"], f"slug-{i}")
    page = await admin_client.get(f"{API}/questions/", params={"limit": 2})
    assert page.status_code == 200
    assert len(page.json()["items"]) == 2
    assert page.json()["total"] == 5


async def test_answer_crud(admin_client, user_client):
    cat = await new_category(admin_client)
    q = await new_question(admin_client, cat["id"])
    r = await admin_client.post(
        f"{API}/questions/{q['id']}/answers/", json={"content": BLOCK, "is_published": True}
    )
    assert r.status_code in (200, 201), r.text
    ans = r.json()
    got = await user_client.get(f"{API}/questions/{q['id']}/answers/{ans['id']}")
    assert got.status_code == 200
    upd = await admin_client.put(
        f"{API}/questions/{q['id']}/answers/{ans['id']}", json={"is_published": False}
    )
    assert upd.status_code == 200, upd.text
    hidden = await user_client.get(f"{API}/questions/{q['id']}/answers/{ans['id']}")
    assert hidden.status_code == 404


# ---------------------------------------------------------------- companies
async def test_company_crud(admin_client, user_client):
    r = await admin_client.post(f"{API}/companies/", json={"name": "Acme", "slug": "acme"})
    assert r.status_code in (200, 201), r.text
    cid = r.json()["id"]
    assert (await user_client.get(f"{API}/companies/{cid}")).status_code == 200
    assert any(
        c["slug"] == "acme" for c in (await user_client.get(f"{API}/companies/")).json()["items"]
    )
    p = await admin_client.patch(f"{API}/companies/{cid}", json={"description": "d"})
    assert p.status_code == 200, p.text
    assert (await admin_client.delete(f"{API}/companies/{cid}")).status_code in (200, 204)


# ---------------------------------------------------------------- completion / favorites
async def test_complete_and_favorite_flow(admin_client, user_client):
    cat = await new_category(admin_client)
    q = await new_question(admin_client, cat["id"])
    qid = q["id"]
    assert (await user_client.post(f"{API}/questions/{qid}/complete")).status_code in (200, 201)
    assert (await user_client.get(f"{API}/questions/{qid}/is-completed")).json()
    stats = await user_client.get(f"{API}/questions/completion/stats")
    assert stats.status_code == 200
    assert (await user_client.delete(f"{API}/questions/{qid}/complete")).status_code in (200, 204)

    assert (await user_client.post(f"{API}/questions/{qid}/favorite")).status_code in (200, 201)
    fav = await user_client.get(f"{API}/questions/favorites/list")
    assert fav.status_code == 200
    assert fav.json()["total"] == 1
    assert (await user_client.delete(f"{API}/questions/{qid}/favorite")).status_code in (200, 204)


# ---------------------------------------------------------------- roadmaps
async def test_roadmap_create_read_delete(admin_client, client):
    cat = await new_category(admin_client)
    q = await new_question(admin_client, cat["id"])
    r = await admin_client.post(
        f"{API}/roadmaps/",
        json={
            "title": "Python path",
            "profession": "python",
            "roadmap_items": [
                {"question_ids": [q["id"]], "order": 1, "title": "Step", "category_id": cat["id"]}
            ],
        },
    )
    assert r.status_code in (200, 201), r.text
    rm = r.json()
    prof = await client.get(f"{API}/roadmaps/professions")
    assert prof.status_code == 200
    assert (await admin_client.delete(f"{API}/roadmaps/{rm['id']}")).status_code in (200, 204)


# ---------------------------------------------------------------- misc
async def test_home_and_root(client):
    assert (await client.get("/")).status_code == 200
    assert (await client.get(f"{API}/home/")).status_code == 200


async def test_unknown_uuid_is_404_not_500(user_client):
    assert (await user_client.get(f"{API}/questions/{uuid4()}")).status_code == 404


async def test_malformed_uuid_is_422(user_client):
    assert (await user_client.get(f"{API}/questions/not-a-uuid")).status_code == 422


async def test_query_counter_fixture_counts_statements(client, count_queries):
    with count_queries() as stmts:
        r = await client.get(f"{API}/roadmaps/professions")
    assert r.status_code == 200
    assert 1 <= len(stmts) <= 5, stmts


async def test_cors_preflight_allowed_origin(client):
    r = await client.options(
        f"{API}/questions/",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"},
    )
    assert r.status_code in (200, 204)
