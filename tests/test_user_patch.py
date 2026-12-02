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


@requires_db
class AdminPatchHardeningTests(ApiTestCase):
    async def asyncSetUp(self):
        await super().asyncSetUp()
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
            user = User(first_name="Us", last_name="Er", email="user@x.com", password=hashed)
            s.add_all([admin, user])
            await s.commit()
            self.admin_id, self.user_id = admin.id, user.id
        r = await self.client.post(
            "/api/v1/auth/login", json={"email": "admin@x.com", "password": PASSWORD}
        )
        self.assertEqual(r.status_code, 200)

    async def test_explicit_nulls_are_422(self):
        for field in ("role", "is_active", "email", "first_name", "is_admin"):
            r = await self.client.patch(f"/api/v1/users/{self.user_id}", json={field: None})
            self.assertEqual(r.status_code, 422, field)

    async def test_duplicate_email_is_409(self):
        r = await self.client.patch(f"/api/v1/users/{self.user_id}", json={"email": "ADMIN@x.com"})
        self.assertEqual(r.status_code, 409, r.text)

    async def test_role_and_is_admin_stay_in_sync(self):
        r = await self.client.patch(f"/api/v1/users/{self.user_id}", json={"role": "admin"})
        self.assertEqual((r.json()["role"], r.json()["is_admin"]), ("admin", True))
        r = await self.client.patch(f"/api/v1/users/{self.user_id}", json={"is_admin": False})
        self.assertEqual((r.json()["role"], r.json()["is_admin"]), ("user", False))
        r = await self.client.patch(
            f"/api/v1/users/{self.user_id}", json={"role": "admin", "is_admin": False}
        )
        self.assertEqual(r.status_code, 422)

    async def test_admin_cannot_lock_out_self(self):
        for body in ({"is_active": False}, {"role": "user"}, {"is_admin": False}):
            r = await self.client.patch(f"/api/v1/users/{self.admin_id}", json=body)
            self.assertEqual(r.status_code, 409, body)
        ok = await self.client.patch(f"/api/v1/users/{self.admin_id}", json={"first_name": "Boss"})
        self.assertEqual(ok.status_code, 200)
