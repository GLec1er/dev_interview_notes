import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import bcrypt

from app.core import auth
from app.core.auth import SecurityUtils, check_password_backend
from app.schemas.user import UserLogin
from app.services.user import AuthService


class PasswordHashingTests(unittest.IsolatedAsyncioTestCase):
    async def test_hash_and_verify_roundtrip(self):
        hashed = await SecurityUtils.aget_password_hash("s3cret-pass")
        self.assertTrue(hashed.startswith("$argon2id$"))
        self.assertTrue(await SecurityUtils.averify_password("s3cret-pass", hashed))
        self.assertFalse(await SecurityUtils.averify_password("other", hashed))

    async def test_verifies_existing_2b_hash(self):
        existing = bcrypt.hashpw(b"legacy-pass", bcrypt.gensalt(rounds=12)).decode()
        self.assertTrue(existing.startswith("$2b$"))
        self.assertTrue(await SecurityUtils.averify_password("legacy-pass", existing))

    def test_probe_fails_fast_when_backend_broken(self):
        with patch.object(auth.password_hash, "hash", side_effect=RuntimeError("no bcrypt")):
            with self.assertRaises(RuntimeError):
                check_password_backend()

    def test_probe_passes_with_working_backend(self):
        check_password_backend()


class LoginDoesNotSwallowBackendErrors(unittest.IsolatedAsyncioTestCase):
    async def test_backend_error_is_not_reported_as_invalid_credentials(self):
        user = SimpleNamespace(
            id=1,
            email="a@b.com",
            password="$2b$12$x",
            locked_until=None,
            first_name="A",
        )
        repo = MagicMock()
        repo.get_for_login = AsyncMock(return_value=user)
        repo.unlock_user_if_expired = AsyncMock()
        repo.session.commit = AsyncMock()
        repo.get = AsyncMock(return_value=user)
        repo.increment_failed_login_attempts = AsyncMock(return_value=(1, None))
        security = MagicMock()
        security.averify_and_update = AsyncMock(side_effect=RuntimeError("bcrypt missing"))
        service = AuthService(repo, security, email_service=MagicMock())

        with self.assertRaises(RuntimeError):
            await service.login(UserLogin(email="a@b.com", password="whatever1"))
        repo.increment_failed_login_attempts.assert_not_called()

    async def test_unknown_hash_is_generic_failure_and_counts_attempt(self):
        from pwdlib.exceptions import UnknownHashError

        user = SimpleNamespace(
            id=1,
            email="a@b.com",
            password="garbage",
            locked_until=None,
            first_name="A",
        )
        repo = MagicMock()
        repo.get_for_login = AsyncMock(return_value=user)
        repo.unlock_user_if_expired = AsyncMock()
        repo.get = AsyncMock(return_value=user)
        repo.increment_failed_login_attempts = AsyncMock(return_value=(1, None))
        repo.session.commit = AsyncMock()
        security = MagicMock()
        security.averify_and_update = AsyncMock(
            side_effect=UnknownHashError("hash could not be identified")
        )
        repo.session.commit = AsyncMock()
        service = AuthService(repo, security, email_service=MagicMock())

        with self.assertRaises(ValueError) as ctx:
            await service.login(UserLogin(email="a@b.com", password="whatever1"))
        self.assertEqual(str(ctx.exception), "Invalid credentials")
        repo.increment_failed_login_attempts.assert_awaited_once()


class CookieSecureTests(unittest.IsolatedAsyncioTestCase):
    async def test_secure_flag_is_case_insensitive_for_production(self):
        from fastapi import Response

        from app.services import auth as auth_service

        for env, expected in (("production", True), ("Production", True), ("development", False)):
            fake = SimpleNamespace(
                is_production=env.lower() == "production",
                app=SimpleNamespace(environment=env),
                auth=auth_service.settings.auth,
            )
            with patch.object(auth_service, "settings", fake):
                resp = Response()
                await auth_service.set_cookies(resp, access_token="t", refresh_token="r")
            cookies = [h.decode() for k, h in resp.raw_headers if k == b"set-cookie"]
            self.assertTrue(all(("Secure" in c) == expected for c in cookies), (env, cookies))


if __name__ == "__main__":
    unittest.main()


class LegacyHashMigrationTests(unittest.IsolatedAsyncioTestCase):
    async def test_legacy_2b_hash_verifies_and_is_flagged_for_rehash(self):
        legacy = bcrypt.hashpw(b"legacy-pass", bcrypt.gensalt(rounds=4)).decode()
        self.assertTrue(legacy.startswith("$2b$"))
        ok, new_hash = await SecurityUtils.averify_and_update("legacy-pass", legacy)
        self.assertTrue(ok)
        self.assertTrue(new_hash.startswith("$argon2id$"))
        self.assertTrue(await SecurityUtils.averify_password("legacy-pass", new_hash))

    async def test_wrong_password_against_legacy_hash_fails(self):
        legacy = bcrypt.hashpw(b"legacy-pass", bcrypt.gensalt(rounds=4)).decode()
        ok, new_hash = await SecurityUtils.averify_and_update("nope", legacy)
        self.assertFalse(ok)
        self.assertIsNone(new_hash)

    async def test_current_hash_is_not_rehashed(self):
        h = await SecurityUtils.aget_password_hash("pass-word")
        ok, new_hash = await SecurityUtils.averify_and_update("pass-word", h)
        self.assertTrue(ok)
        self.assertIsNone(new_hash)
