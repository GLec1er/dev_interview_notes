"""Основной модуль конфигурации."""

from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

# Загружаем переменные окружения из .env файла
# Путь: от configs/__init__.py нужно подняться на 3 уровня вверх
# configs -> core -> app -> корень проекта
env_path = Path(__file__).parent.parent.parent.parent / ".env"
load_dotenv(env_path)
load_dotenv()

from app.core.configs.ai import get_ai_settings
from app.core.configs.app import get_app_settings
from app.core.configs.auth import get_auth_settings
from app.core.configs.billing import get_billing_settings
from app.core.configs.database import get_database_settings
from app.core.configs.email import get_email_settings
from app.core.configs.jobs import get_jobs_settings

MIN_SECRET_LENGTH = 32
INSECURE_SECRETS = {
    "secretkey1234567890",
    "refreshsecretkey1234567890",
    "changeme",
    "secret",
}


def production_config_problems(app, auth, database, email=None) -> list[str]:
    """Список проблем конфигурации, недопустимых в production."""
    problems: list[str] = []
    if app.debug:
        problems.append("DEBUG must be false")
    for name, secret in (
        ("SECRET_KEY", auth.secret_key.get_secret_value()),
        ("REFRESH_SECRET_KEY", auth.refresh_secret_key.get_secret_value()),
    ):
        if secret.lower() in INSECURE_SECRETS or secret.upper().startswith("CHANGE_ME"):
            problems.append(f"{name} is a default/placeholder value")
        elif len(secret) < MIN_SECRET_LENGTH:
            problems.append(f"{name} must be at least {MIN_SECRET_LENGTH} characters")
    if auth.secret_key.get_secret_value() == auth.refresh_secret_key.get_secret_value():
        problems.append("SECRET_KEY and REFRESH_SECRET_KEY must differ")
    if database.db_password in ("", "postgres") or database.db_password.upper().startswith(
        "CHANGE_ME"
    ):
        problems.append("DB_PASSWORD is a default/placeholder value")
    if email is not None and email.smtp_security == "none":
        problems.append("SMTP_SECURITY=none is not allowed (use starttls or tls)")
    return problems


class Settings:
    """Основные настройки приложения."""

    def __init__(self):
        self.app = get_app_settings()
        self.database = get_database_settings()
        self.auth = get_auth_settings()
        self.email = get_email_settings()
        self.ai = get_ai_settings()
        self.billing = get_billing_settings()
        self.jobs = get_jobs_settings()
        if self.is_production:
            problems = production_config_problems(self.app, self.auth, self.database, self.email)
            if problems:
                raise ValueError("Insecure production configuration: " + "; ".join(problems))

    @property
    def is_production(self) -> bool:
        """Проверка, является ли окружение production."""
        return self.app.environment.lower() == "production"

    @property
    def is_development(self) -> bool:
        """Проверка, является ли окружение development."""
        return self.app.environment.lower() == "development"

    @property
    def is_testing(self) -> bool:
        """Проверка, является ли окружение testing."""
        return self.app.environment.lower() == "testing"


@lru_cache
def get_settings() -> Settings:
    """Получить кешированные настройки."""
    return Settings()


settings = get_settings()
