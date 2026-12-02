import json
import os
import subprocess
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import httpx
from pydantic import SecretStr

from app.core.configs import production_config_problems
from tests.db_support import ApiTestCase, requires_db

ROOT = Path(__file__).resolve().parent.parent
STRONG_A, STRONG_B = "a" * 40, "b" * 40


def cfg(debug=False, secret=STRONG_A, refresh=STRONG_B, db_password="x" * 20):
    return (
        SimpleNamespace(debug=debug),
        SimpleNamespace(secret_key=SecretStr(secret), refresh_secret_key=SecretStr(refresh)),
        SimpleNamespace(db_password=db_password),
    )


class ProductionConfigTests(unittest.TestCase):
    def test_strong_config_has_no_problems(self):
        self.assertEqual(production_config_problems(*cfg()), [])

    def test_rejects_debug_default_short_and_equal_secrets(self):
        self.assertTrue(production_config_problems(*cfg(debug=True)))
        self.assertTrue(production_config_problems(*cfg(secret="secretkey1234567890")))
        self.assertTrue(production_config_problems(*cfg(refresh="short")))
        self.assertTrue(production_config_problems(*cfg(refresh=STRONG_A)))
        self.assertTrue(production_config_problems(*cfg(db_password="postgres")))

    def _import_app(self, **env):
        full = {**os.environ, "ENVIRONMENT": "production", **env}
        code = (
            "import json; from app.core.main import app; "
            "print(json.dumps([app.docs_url, app.redoc_url, app.openapi_url]))"
        )
        return subprocess.run(
            [sys.executable, "-c", code],
            cwd=ROOT,
            env=full,
            capture_output=True,
            text=True,
        )

    def test_production_start_fails_with_default_secret_and_disables_docs_when_valid(self):
        bad = self._import_app(
            DEBUG="false",
            SECRET_KEY="secretkey1234567890",
            REFRESH_SECRET_KEY=STRONG_B,
            DB_PASSWORD="x" * 20,
        )
        self.assertNotEqual(bad.returncode, 0)
        self.assertIn("Insecure production configuration", bad.stderr)

        good = self._import_app(
            DEBUG="false", SECRET_KEY=STRONG_A, REFRESH_SECRET_KEY=STRONG_B, DB_PASSWORD="x" * 20
        )
        self.assertEqual(good.returncode, 0, good.stderr[-500:])
        self.assertEqual(json.loads(good.stdout.strip().splitlines()[-1]), [None, None, None])


class HealthTests(unittest.IsolatedAsyncioTestCase):
    async def test_ready_returns_503_without_details_when_db_down(self):
        from app.core.main import app, engine

        secret_detail = "password authentication failed for user hunter2"
        with patch.object(type(engine), "connect", side_effect=RuntimeError(secret_detail)):
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://t"
            ) as client:
                r = await client.get("/health/ready")
                live = await client.get("/health/live")
        self.assertEqual(r.status_code, 503)
        self.assertNotIn("hunter2", r.text)
        self.assertNotIn("version", r.text.lower())
        self.assertEqual(live.status_code, 200)


@requires_db
class SortValidationTests(ApiTestCase):
    async def test_unknown_sort_by_is_422(self):
        from app.core.auth import SecurityUtils
        from app.db.models.auth import User

        hashed = await SecurityUtils.aget_password_hash("Passw0rd!x")
        async with self.session_factory() as s:
            s.add(User(first_name="Us", last_name="Er", email="u@x.com", password=hashed))
            await s.commit()
        await self.client.post(
            "/api/v1/auth/login", json={"email": "u@x.com", "password": "Passw0rd!x"}
        )
        bad = await self.client.get("/api/v1/questions/", params={"sort_by": "answers"})
        self.assertEqual(bad.status_code, 422)
        ok = await self.client.get("/api/v1/questions/", params={"sort_by": "title"})
        self.assertEqual(ok.status_code, 200, ok.text)


class SmtpSecurityTests(unittest.TestCase):
    def kwargs(self, security, port=587):
        from app.services.smtp import smtp_client_kwargs

        return smtp_client_kwargs(
            SimpleNamespace(smtp_security=security, smtp_server="h", smtp_port=port)
        )

    def test_starttls_is_mandatory_by_default(self):
        k = self.kwargs("starttls")
        self.assertTrue(k["start_tls"] is True and k["use_tls"] is False)
        self.assertEqual(k["tls_context"].verify_mode.name, "CERT_REQUIRED")
        self.assertTrue(k["tls_context"].check_hostname)

    def test_implicit_tls(self):
        k = self.kwargs("tls", 465)
        self.assertTrue(k["use_tls"] is True and k["start_tls"] is False)

    def test_default_setting_is_starttls_and_none_forbidden_in_production(self):
        from app.core.configs.email import EmailSettings

        self.assertEqual(EmailSettings.model_fields["smtp_security"].default, "starttls")
        problems = production_config_problems(*cfg(), SimpleNamespace(smtp_security="none"))
        self.assertTrue(any("SMTP_SECURITY" in p for p in problems))
