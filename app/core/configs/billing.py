"""Платёжный провайдер. Пока есть только ``mock``: оплата подтверждается кнопкой на сайте."""

from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class BillingSettings(BaseSettings):
    payments_provider: Literal["mock"] = Field(default="mock", alias="PAYMENTS_PROVIDER")
    # Незавершённый платёж за тот же тариф переиспользуется столько минут (защита от дублей)
    pending_payment_ttl_minutes: int = Field(
        default=60, ge=1, le=24 * 60, alias="PAYMENTS_PENDING_TTL_MINUTES"
    )

    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", case_sensitive=False, extra="ignore"
    )


@lru_cache
def get_billing_settings() -> BillingSettings:
    return BillingSettings()
