from tests.db_support import ApiTestCase, requires_db

PASSWORD = "Passw0rd!x"


@requires_db
class AdminPatchUserTests(ApiTestCase):
    async def test_patch_is_active_keeps_other_fields(self):
        from app.core.auth import SecurityUtils
        from app.db.models.auth import User, UserRole

        hashed = await SecurityUtils.aget_password_hash(PASSWORD)
        async with self.session_factory() as s:
            admin = User(
                first_name="Ad",
                last_name="Min",
                email="admin@x.com",
                password=hashed,
                is_admin=True,
                role=UserRole.ADMIN,
            )
            other = User(
                first_name="Other",
                last_name="Admin",
                email="other@x.com",
                password=hashed,
                is_admin=True,
                role=UserRole.ADMIN,
            )
            s.add_all([admin, other])
            await s.commit()
            other_id = other.id
        login = await self.client.post(
            "/api/v1/auth/login", json={"email": "admin@x.com", "password": PASSWORD}
        )
        self.assertEqual(login.status_code, 200)

        r = await self.client.patch(f"/api/v1/users/{other_id}", json={"is_active": False})
        self.assertEqual(r.status_code, 200, r.text)
        body = r.json()
        self.assertFalse(body["is_active"])
        self.assertTrue(body["is_admin"])  # not reset by a partial update
        self.assertEqual(body["role"], "admin")
        self.assertEqual(body["first_name"], "Other")

        empty = await self.client.patch(f"/api/v1/users/{other_id}", json={})
        self.assertEqual(empty.status_code, 400)
