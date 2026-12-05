"""Схемы управления ИИ-проверкой из админки. Ключ провайдера наружу не отдаётся."""

from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field, field_validator

MODEL_PATTERN = r"^[A-Za-z0-9][A-Za-z0-9._:/-]{0,79}$"


def is_header_safe_key(value: str) -> bool:
    """Ключ уходит в заголовок ``Authorization``: только печатные ASCII-символы без пробелов."""
    return value.isascii() and value.isprintable() and not any(ch.isspace() for ch in value)


def _clean_key(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    if not value:
        return None
    if not is_header_safe_key(value):
        raise ValueError("Ключ может содержать только латинские буквы, цифры и знаки, без пробелов")
    return value


class AIModelOption(BaseModel):
    id: str
    price_in_rub: float = Field(description="₽ за 1 млн входных токенов")
    price_out_rub: float = Field(description="₽ за 1 млн выходных токенов")


class AIUsage(BaseModel):
    today_reviews: int
    today_failed: int
    today_cost_rub: Decimal
    month_reviews: int
    month_cost_rub: Decimal


class AIAdminSettings(BaseModel):
    enabled: bool = Field(description="Переключатель в админке")
    effective_enabled: bool = Field(description="Проверка реально доступна пользователям")
    model: str
    daily_limit_per_user: int
    key_set: bool
    key_source: Literal["admin", "env"] | None
    key_hint: str | None = Field(description="Последние символы ключа, например «…a1b2»")
    key_unreadable: bool = Field(
        description="Ключ из админки не расшифровывается (сменился SECRET_KEY)"
    )
    env_key_set: bool
    env_model: str
    env_daily_limit: int
    models: list[AIModelOption]
    usage: AIUsage
    updated_at: datetime | None


class AIAdminSettingsUpdate(BaseModel):
    """Частичное обновление: неотправленное поле не меняется, ``null`` — «как в окружении»."""

    enabled: bool | None = None
    model: str | None = Field(default=None, pattern=MODEL_PATTERN)
    daily_limit_per_user: int | None = Field(default=None, ge=0, le=1000)
    api_key: str | None = Field(default=None, max_length=300, description="Новый ключ ProxyAPI")
    clear_api_key: bool = False

    _key = field_validator("api_key")(_clean_key)


class AITestRequest(BaseModel):
    api_key: str | None = Field(
        default=None, max_length=300, description="Проверить ещё не сохранённый ключ"
    )
    model: str | None = Field(default=None, pattern=MODEL_PATTERN)

    _key = field_validator("api_key")(_clean_key)


class AITestResult(BaseModel):
    ok: bool
    model: str
    message: str
