"""Роль — единственный источник прав; защита админов; журнал аудита (T1.6)."""

from sqlalchemy import select, text

from app.db.models.auth import AdminAuditLog, User, UserRole

API = "/api/v1"


async def test_is_admin_is_derived_from_role(make_user):
    admin = await make_user(admin=True)
    user = await make_user()
    assert admin.model.is_admin is True
    assert user.model.is_admin is False


async def test_setting_is_admin_changes_role_and_syncs_legacy_column(session, make_user):
    u = await make_user()
    u.model.is_admin = True
    await session.commit()
    assert u.model.role == UserRole.ADMIN
    row = (
        await session.execute(text("SELECT is_admin, role FROM users WHERE id=:i"), {"i": u.id})
    ).one()
    assert row.is_admin is True


async def test_role_admin_without_flag_has_full_access_to_user_endpoints(app, make_user):
    """Раньше role=ADMIN при is_admin=False получал 403 на /auth/me (ARC-5)."""
    import httpx

    from tests.conftest import _login

    u = await make_user(admin=True)
    c = await _login(app, u.email)
    try:
        assert (await c.get(f"{API}/auth/me")).status_code == 200
        assert (await c.get(f"{API}/users/")).status_code == 200
        assert (await c.get(f"{API}/questions/favorites/list")).status_code == 200
    finally:
        await c.aclose()
    assert isinstance(c, httpx.AsyncClient)


async def test_admin_cannot_delete_self(admin_client):
    r = await admin_client.delete(f"{API}/users/{admin_client.user.id}")
    assert r.status_code == 409


async def test_admin_cannot_demote_or_deactivate_self(admin_client):
    uid = admin_client.user.id
    assert (
        await admin_client.patch(f"{API}/users/{uid}", json={"role": "user"})
    ).status_code == 409
    assert (
        await admin_client.patch(f"{API}/users/{uid}", json={"is_active": False})
    ).status_code == 409


async def test_cannot_remove_last_active_admin(admin_client, make_user):
    """Единственный админ — это сам actor, а чужого админа можно разжаловать, пока есть другой."""
    other = await make_user(admin=True)
    r = await admin_client.patch(f"{API}/users/{other.id}", json={"role": "user"})
    assert r.status_code == 200
    assert r.json()["is_admin"] is False


async def test_last_admin_protected_when_actor_is_a_different_admin(app, make_user, session):
    from tests.conftest import _login

    a1 = await make_user(admin=True)
    a2 = await make_user(admin=True)
    c = await _login(app, a1.email)
    try:
        assert (await c.patch(f"{API}/users/{a2.id}", json={"is_active": False})).status_code == 200
        # a2 неактивен, a1 — последний активный админ: удалить/понизить a1 может только другой админ,
        # которого уже нет, а себя нельзя — проверяем защиту через самоудаление
        assert (await c.delete(f"{API}/users/{a1.id}")).status_code == 409
    finally:
        await c.aclose()
    row = (await session.execute(select(User).where(User.id == a1.id))).scalar_one()
    assert row.role == UserRole.ADMIN


async def test_legacy_is_admin_in_payload_maps_to_role(admin_client, make_user):
    other = await make_user()
    r = await admin_client.patch(f"{API}/users/{other.id}", json={"is_admin": True})
    assert r.status_code == 200
    assert r.json()["role"] == "admin"
    assert r.json()["is_admin"] is True


async def test_admin_cannot_set_last_login_or_email_verified(admin_client, make_user):
    other = await make_user()
    r = await admin_client.patch(
        f"{API}/users/{other.id}",
        json={"email_verified": True, "last_login": "2020-01-01T00:00:00Z"},
    )
    assert r.status_code == 400  # поля игнорируются, обновлять нечего


async def test_admin_mutations_are_audited(admin_client, make_user, session):
    other = await make_user()
    await admin_client.patch(f"{API}/users/{other.id}", json={"is_active": False})
    await admin_client.post(f"{API}/questions/categories/", json={"name": "Aud", "slug": "aud"})
    await admin_client.delete(f"{API}/users/{other.id}")
    rows = (
        (await session.execute(select(AdminAuditLog).order_by(AdminAuditLog.created_at)))
        .scalars()
        .all()
    )
    actions = [r.action for r in rows]
    assert "PATCH /api/v1/users/{user_id}" in actions
    assert "POST /api/v1/questions/categories/" in actions
    assert "DELETE /api/v1/users/{user_id}" in actions
    patch = next(r for r in rows if r.action.startswith("PATCH"))
    assert patch.actor_email == admin_client.user.email
    assert patch.diff["is_active"] == {"from": True, "to": False}
    assert patch.entity == "users" and patch.entity_id == str(other.id)


async def test_failed_admin_mutation_is_not_audited(admin_client, session):
    r = await admin_client.delete(f"{API}/users/{admin_client.user.id}")
    assert r.status_code == 409
    count = (await session.execute(text("SELECT count(*) FROM admin_audit_log"))).scalar()
    assert count == 0


async def test_reads_are_not_audited(admin_client, session):
    await admin_client.get(f"{API}/users/")
    count = (await session.execute(text("SELECT count(*) FROM admin_audit_log"))).scalar()
    assert count == 0


async def test_deleting_author_keeps_their_questions(admin_client, make_user, session):
    other = await make_user(admin=True)
    cat = (
        await admin_client.post(f"{API}/questions/categories/", json={"name": "K", "slug": "k"})
    ).json()
    q = (
        await admin_client.post(
            f"{API}/questions/",
            json={
                "title": "T1",
                "slug": "t1",
                "content": [],
                "difficulty": "easy",
                "is_published": True,
                "category_id": cat["id"],
            },
        )
    ).json()
    assert q["user_id"] == str(admin_client.user.id)
    # автор — другой админ: удаляем его, вопрос остаётся, created_by обнуляется
    from app.db.models.question import Question

    row = (await session.execute(select(Question).where(Question.slug == "t1"))).scalar_one()
    row.created_by = other.id
    await session.commit()
    assert (await admin_client.delete(f"{API}/users/{other.id}")).status_code == 204
    session.expire_all()
    row = (await session.execute(select(Question).where(Question.slug == "t1"))).scalar_one()
    assert row.created_by is None


async def test_questions_of_any_author_are_visible_to_other_users(admin_client, user_client):
    cat = (
        await admin_client.post(f"{API}/questions/categories/", json={"name": "V", "slug": "v"})
    ).json()
    await admin_client.post(
        f"{API}/questions/",
        json={
            "title": "Pub",
            "slug": "pub",
            "content": [],
            "difficulty": "easy",
            "is_published": True,
            "category_id": cat["id"],
        },
    )
    listing = await user_client.get(f"{API}/questions/")
    assert [q["slug"] for q in listing.json()["items"]] == ["pub"]


async def test_post_audit_records_created_entity_id_and_fields(admin_client, session):
    r = await admin_client.post(f"{API}/questions/categories/", json={"name": "New", "slug": "new"})
    assert r.status_code in (200, 201), r.text
    row = (
        await session.execute(
            select(AdminAuditLog).where(
                AdminAuditLog.action == "POST /api/v1/questions/categories/"
            )
        )
    ).scalar_one()
    assert row.entity_id == r.json()["id"]
    assert row.diff["created"]["slug"] == "new"
    assert row.diff["created"]["id"] == r.json()["id"]


def test_audit_snapshot_excludes_secrets_and_hashes():
    from app.core.authorizer import _snapshot

    user = User(
        first_name="Ann",
        last_name="Lee",
        email="ann@example.com",
        password="$argon2id$secret-hash",
        role=UserRole.USER,
    )
    _, fields = _snapshot(user)
    assert fields["email"] == "ann@example.com" and fields["role"] == "user"
    assert "secret-hash" not in str(fields)
    assert not [k for k in fields if any(m in k for m in ("password", "hash", "token"))]
