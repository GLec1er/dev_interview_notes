"""Test defaults so the suite runs without a local .env (CI, clean checkout)."""

import os

for key, value in {
    "SMTP_SERVER": "smtp.test.local",
    "SMTP_PORT": "465",
    "SMTP_USER": "test@test.local",
    "SMTP_PASSWORD": "test-password",
    "SENDER_EMAIL": "test@test.local",
    "SENDER_NAME": "Test",
    "PASSWORD_RESET_EXPIRE_MINUTES": "30",
    "FRONTEND_BASE_URL": "http://localhost:5173",
}.items():
    os.environ.setdefault(key, value)

# Integration tests need a throwaway Postgres: export TEST_DB_PORT (and optionally
# TEST_DB_HOST/TEST_DB_USER/TEST_DB_PASSWORD/TEST_DB_NAME). These override .env
# *before* the app is imported, so a developer database is never touched.
if os.environ.get("TEST_DB_PORT"):
    os.environ["DB_HOST"] = os.environ.get("TEST_DB_HOST", "localhost")
    os.environ["DB_PORT"] = os.environ["TEST_DB_PORT"]
    os.environ["DB_USER"] = os.environ.get("TEST_DB_USER", "postgres")
    os.environ["DB_PASSWORD"] = os.environ.get("TEST_DB_PASSWORD", "")
    os.environ["DB_NAME"] = os.environ.get("TEST_DB_NAME", "t0")
