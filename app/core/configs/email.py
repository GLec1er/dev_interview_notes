from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class EmailSettings(BaseSettings):
    """Настройки электронной почты."""

    # SMTP сервер
    smtp_server: str = Field(
        alias="SMTP_SERVER",
    )
    smtp_port: int = Field(alias="SMTP_PORT")
    smtp_user: str = Field(alias="SMTP_USER")
    smtp_password: str = Field(alias="SMTP_PASSWORD")
    # starttls (по умолчанию, порт 587), tls (порт 465) или none (только dev, например Mailpit)
    smtp_security: Literal["starttls", "tls", "none"] = Field(
        default="starttls", alias="SMTP_SECURITY"
    )

    # От кого отправлять письма
    sender_email: str = Field(alias="SENDER_EMAIL")
    sender_name: str = Field(alias="SENDER_NAME")

    # Кому уходят отзывы (по умолчанию прежний адрес владельца)
    feedback_recipient: str = Field(default="grisha.lavrov.178@mail.ru", alias="FEEDBACK_RECIPIENT")

    # Времена жизни ссылок
    password_reset_expire_minutes: int = Field(alias="PASSWORD_RESET_EXPIRE_MINUTES")

    frontend_base_url: str = Field(alias="FRONTEND_BASE_URL")

    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", case_sensitive=False, extra="ignore"
    )


@lru_cache
def get_email_settings() -> EmailSettings:
    """Получить кешированные настройки приложения."""
    return EmailSettings()
