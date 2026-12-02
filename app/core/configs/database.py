"""Конфигурация базы данных."""

from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class DatabaseSettings(BaseSettings):
    """Настройки базы данных."""

    # PostgreSQL
    db_host: str = Field(
        default="postgres",
        description="Хост базы данных",
    )
    db_port: int = Field(
        default=5432,
        description="Порт базы данных",
    )
    db_user: str = Field(
        default="postgres",
        description="Пользователь базы данных",
    )
    db_password: str = Field(
        default="postgres",
        description="Пароль базы данных",
    )
    db_name: str = Field(
        default="interview_notes",
        description="Имя базы данных",
    )

    db_echo: bool = Field(default=False, description="Логировать каждый SQL (только для отладки)")

    # Connection pool settings
    db_pool_size: int = Field(
        default=20,
        description="Размер пула соединений",
    )
    db_max_overflow: int = Field(
        default=10,
        description="Максимальное переполнение пула",
    )
    db_pool_timeout: int = Field(
        default=30,
        description="Таймаут пула в секундах",
    )
    db_pool_recycle: int = Field(
        default=1800,
        description="Время жизни соединения в секундах",
    )
    db_pool_pre_ping: bool = Field(
        default=True,
        description="Включить авто-проверку соединений",
    )

    # Таймауты: запрос не может висеть дольше statement_timeout, «забытая» транзакция —
    # дольше idle_in_transaction_timeout (иначе она держит блокировки и соединение пула)
    db_command_timeout: float = Field(
        default=10.0, description="Клиентский таймаут команды asyncpg, секунды"
    )
    db_statement_timeout_ms: int = Field(
        default=5000, description="statement_timeout сессии Postgres, мс (0 — без ограничения)"
    )
    db_idle_in_transaction_timeout_ms: int = Field(
        default=15000, description="idle_in_transaction_session_timeout, мс (0 — без ограничения)"
    )
    db_application_name: str = Field(
        default="interviewbox-api", description="application_name в pg_stat_activity"
    )

    # Database URLs
    @property
    def database_url(self) -> str:
        """Получить URL для подключения к базе данных."""
        return (
            f"postgresql+asyncpg://{self.db_user}:{self.db_password}"
            f"@{self.db_host}:{self.db_port}/{self.db_name}"
        )

    @property
    def connect_args(self) -> dict:
        """connect_args для asyncpg: таймауты и имя приложения."""
        return {
            "command_timeout": self.db_command_timeout,
            "server_settings": {
                "statement_timeout": str(self.db_statement_timeout_ms),
                "idle_in_transaction_session_timeout": str(self.db_idle_in_transaction_timeout_ms),
                "application_name": self.db_application_name,
            },
        }

    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", case_sensitive=False, extra="ignore"
    )


@lru_cache
def get_database_settings() -> DatabaseSettings:
    """Получить кешированные настройки приложения."""
    return DatabaseSettings()
