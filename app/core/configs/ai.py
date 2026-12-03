"""ИИ-проверка ответов на собеседовании (ProxyAPI, OpenAI-совместимый chat/completions).

Ключ хранится только на сервере. Без ``AI_API_KEY`` функция выключена: эндпоинт отвечает 503,
фронтенд прячет кнопку проверки.
"""

from functools import lru_cache

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

# Цены ProxyAPI в рублях за 1 млн токенов (вход, выход) на 2026-10-13, как в репозитории english.
MODEL_PRICES_RUB: dict[str, tuple[float, float]] = {
    "openai/gpt-5.6-luna": (60.0, 360.0),
    "openai/gpt-5-mini": (65.0, 516.0),
}


class AISettings(BaseSettings):
    api_key: SecretStr = Field(default=SecretStr(""), alias="AI_API_KEY")
    base_url: str = Field(default="https://api.proxyapi.ru/v1", alias="AI_BASE_URL")
    # Самая дешёвая модель ProxyAPI из проверенных; сменить можно без деплоя кода
    model: str = Field(default="openai/gpt-5.6-luna", alias="AI_MODEL")
    timeout_seconds: float = Field(default=45.0, gt=0, le=120, alias="AI_TIMEOUT_SECONDS")
    max_completion_tokens: int = Field(
        default=2000, ge=300, le=8000, alias="AI_MAX_COMPLETION_TOKENS"
    )
    # Проверок на пользователя в сутки (UTC). Неудачные вызовы тоже считаются: деньги могли списать
    daily_limit_per_user: int = Field(default=30, ge=0, le=1000, alias="AI_DAILY_LIMIT_PER_USER")

    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", case_sensitive=False, extra="ignore"
    )

    @property
    def enabled(self) -> bool:
        return bool(self.api_key.get_secret_value().strip()) and self.daily_limit_per_user > 0


@lru_cache
def get_ai_settings() -> AISettings:
    return AISettings()
