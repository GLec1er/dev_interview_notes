import re
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

from sqlalchemy import select, update

from tests.db_support import ApiTestCase, requires_db

PASSWORD = "Passw0rd!x"
NEW_PASSWORD = "N3wPassw0rd!"


@requires_db
class PasswordResetFlowTests(ApiTestCase):
    async def register(self, email="Ivan@Mail.ru"):
        r = await self.client.post(
            "/api/v1/auth/register",
            json={
                "first_name": "Ivan",
                "last_name": "Petrov",
                "email": email,
                "password": PASSWORD,
            },
        )
        self.assertEqual(r.status_code, 201, r.text)
        return r

    async def login(self, email, password=PASSWORD):
        return await self.client.post(
            "/api/v1/auth/login", json={"email": email, "password": password}
        )

    async def forgot(self, email):
        with patch(
            "app.services.email.EmailService.send_password_reset_email",
            new_callable=AsyncMock,
            return_value=True,
        ) as send:
            r = await self.client.post("/api/v1/auth/forgot-password", json={"email": email})
        return r, send

    @staticmethod
    def token_from(send):
        url = send.call_args.args[2]
        return re.search(r"token=([\w\-]+)", url).group(1)

    async def test_forgot_password_response_is_identical_for_known_and_unknown_email(self):
        await self.register()
        known, send_known = await self.forgot("ivan@mail.ru")
        unknown, send_unknown = await self.forgot("nobody@mail.ru")
        self.assertEqual(known.status_code, 200)
        self.assertEqual(unknown.status_code, 200)
        self.assertEqual(known.json(), unknown.json())
        self.assertNotIn("password", known.text.lower().replace("пароля", ""))
        send_known.assert_awaited_once()
        send_unknown.assert_not_called()

    async def test_password_unchanged_without_valid_token(self):
        await self.register()
        await self.forgot("ivan@mail.ru")
        r = await self.client.post(
            "/api/v1/auth/reset-password",
            json={
                "token": "x" * 43,
                "new_password": NEW_PASSWORD,
            },
        )
        self.assertEqual(r.status_code, 400)
        self.assertEqual((await self.login("ivan@mail.ru")).status_code, 200)

    async def test_token_is_single_use_and_revokes_old_tokens(self):
        await self.register()
        old_login = await self.login("ivan@mail.ru")
        self.assertEqual((await self.client.get("/api/v1/auth/me")).status_code, 200)
        _, send = await self.forgot("ivan@mail.ru")
        token = self.token_from(send)

        ok = await self.client.post(
            "/api/v1/auth/reset-password", json={"token": token, "new_password": NEW_PASSWORD}
        )
        self.assertEqual(ok.status_code, 200, ok.text)
        again = await self.client.post(
            "/api/v1/auth/reset-password", json={"token": token, "new_password": "An0therPass!"}
        )
        self.assertEqual(again.status_code, 400)

        # session issued before the reset no longer works
        self.client.cookies.set("access_token", old_login.cookies["access_token"])
        self.assertEqual((await self.client.get("/api/v1/auth/me")).status_code, 401)
        self.client.cookies.clear()
        self.assertEqual((await self.login("ivan@mail.ru")).status_code, 401)
        self.assertEqual((await self.login("ivan@mail.ru", NEW_PASSWORD)).status_code, 200)

    async def test_expired_token_is_rejected(self):
        from app.db.models.auth import PasswordResetToken

        await self.register()
        _, send = await self.forgot("ivan@mail.ru")
        token = self.token_from(send)
        async with self.session_factory() as s:
            await s.execute(
                update(PasswordResetToken).values(
                    expires_at=datetime.now(timezone.utc) - timedelta(minutes=1)
                )
            )
            await s.commit()
        r = await self.client.post(
            "/api/v1/auth/reset-password", json={"token": token, "new_password": NEW_PASSWORD}
        )
        self.assertEqual(r.status_code, 400)
        self.assertEqual((await self.login("ivan@mail.ru")).status_code, 200)

    async def test_only_hash_is_stored(self):
        from app.db.models.auth import PasswordResetToken

        await self.register()
        _, send = await self.forgot("ivan@mail.ru")
        token = self.token_from(send)
        async with self.session_factory() as s:
            stored = (await s.execute(select(PasswordResetToken.token_sha256))).scalar_one()
        self.assertNotEqual(stored, token)
        self.assertEqual(len(stored), 64)


@requires_db
class EmailCaseTests(ApiTestCase):
    async def test_login_is_case_insensitive_and_duplicates_rejected(self):
        payload = {"first_name": "Ivan", "last_name": "Petrov", "password": PASSWORD}
        r = await self.client.post(
            "/api/v1/auth/register", json={**payload, "email": " Ivan@Mail.ru "}
        )
        self.assertEqual(r.status_code, 201, r.text)
        self.assertEqual(r.json()["email"], "ivan@mail.ru")
        for variant in ("Ivan@Mail.ru", "ivan@mail.ru", "IVAN@MAIL.RU"):
            resp = await self.client.post(
                "/api/v1/auth/login", json={"email": variant, "password": PASSWORD}
            )
            self.assertEqual(resp.status_code, 200, variant)
        dup = await self.client.post(
            "/api/v1/auth/register", json={**payload, "email": "IVAN@mail.ru"}
        )
        self.assertEqual(dup.status_code, 409)

    async def test_db_enforces_case_insensitive_uniqueness(self):
        from sqlalchemy.exc import IntegrityError

        from app.db.models.auth import User

        async with self.session_factory() as s:
            s.add(User(first_name="A", last_name="B", email="x@y.com", password="h"))
            await s.commit()
        async with self.session_factory() as s:
            s.add(User(first_name="A", last_name="B", email="X@Y.com", password="h"))
            with self.assertRaises(IntegrityError):
                await s.commit()


@requires_db
class ResetHardeningTests(PasswordResetFlowTests):
    async def test_second_request_within_cooldown_sends_no_email_and_keeps_token(self):
        await self.register()
        _, first = await self.forgot("ivan@mail.ru")
        token = self.token_from(first)
        r, second = await self.forgot("ivan@mail.ru")
        self.assertEqual(r.status_code, 200)
        second.assert_not_called()
        ok = await self.client.post(
            "/api/v1/auth/reset-password", json={"token": token, "new_password": NEW_PASSWORD}
        )
        self.assertEqual(ok.status_code, 200, ok.text)

    async def test_garbage_token_does_not_run_bcrypt(self):
        with patch("app.core.auth.SecurityUtils.aget_password_hash", new_callable=AsyncMock) as h:
            r = await self.client.post(
                "/api/v1/auth/reset-password",
                json={"token": "z" * 43, "new_password": NEW_PASSWORD},
            )
        self.assertEqual(r.status_code, 400)
        h.assert_not_called()

    async def test_forgot_response_time_is_floored_for_unknown_email(self):
        import time

        await self.register()
        started = time.monotonic()
        await self.forgot("nobody@mail.ru")
        self.assertGreaterEqual(time.monotonic() - started, 0.35)
