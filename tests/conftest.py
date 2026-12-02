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
