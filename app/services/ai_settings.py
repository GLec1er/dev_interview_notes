"""Действующие настройки ИИ-проверки: строка из админки поверх ``AI_*`` из окружения.

Пустое поле в ``ai_settings`` значит «как в окружении». Ключ провайдера в БД хранится
зашифрованным Fernet; ключ шифрования выводится из ``SECRET_KEY``. Если ``SECRET_KEY``
сменили, сохранённый ключ не расшифруется: админка покажет это и попросит ввести ключ заново,
а пока действует ключ из окружения (если он есть).
"""

from __future__ import annotations

import base64
import hashlib
import hmac
from dataclasses import dataclass
from datetime import UTC, datetime, time
from decimal import Decimal
from typing import Literal

import httpx
from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.configs import settings
from app.core.configs.ai import MODEL_PRICES_RUB
from app.core.loggers import log
from app.db.models.ai_review import AIReview
from app.db.models.ai_settings import AISettingsRow
from app.db.models.auth import User
from app.schemas.ai_settings import (
    AIAdminSettings,
    AIAdminSettingsUpdate,
    AIModelOption,
    AITestResult,
    AIUsage,
    is_header_safe_key,
)

KeySource = Literal["admin", "env"]
_FERNET_CONTEXT = b"interviewbox:ai-settings:api-key:v1"


@dataclass(frozen=True)
class AIConfig:
    """Настройки, по которым идёт проверка прямо сейчас."""

    api_key: str
    base_url: str
    model: str
    timeout_seconds: float
    max_completion_tokens: int
    daily_limit_per_user: int
    switched_on: bool
    key_source: KeySource | None
    key_hint: str | None
    key_unreadable: bool

    @property
    def enabled(self) -> bool:
        return self.switched_on and bool(self.api_key) and self.daily_limit_per_user > 0


def _fernet() -> Fernet:
    secret = settings.auth.secret_key.get_secret_value().encode()
    derived = hmac.new(secret, _FERNET_CONTEXT, hashlib.sha256).digest()
    return Fernet(base64.urlsafe_b64encode(derived))


def encrypt_key(api_key: str) -> str:
    return _fernet().encrypt(api_key.encode()).decode()


def decrypt_key(token: str) -> str | None:
    try:
        return _fernet().decrypt(token.encode()).decode()
    except (InvalidToken, ValueError):
        return None


def key_hint(api_key: str) -> str:
    return f"…{api_key[-4:]}" if len(api_key) > 8 else "…"


async def get_row(session: AsyncSession) -> AISettingsRow | None:
    return await session.scalar(select(AISettingsRow).where(AISettingsRow.id == 1))


async def load_ai_config(session: AsyncSession) -> AIConfig:
    env = settings.ai
    env_key = env.api_key.get_secret_value().strip()
    row = await get_row(session)

    source: KeySource | None = "env" if env_key else None
    api_key, hint, unreadable = env_key, None, False
    if env_key:
        hint = key_hint(env_key)
    if row is not None and row.api_key_encrypted:
        db_key = decrypt_key(row.api_key_encrypted)
        if db_key:
            api_key, source, hint = db_key, "admin", row.api_key_hint
        else:
            unreadable = True
            log.error("AI settings: stored API key cannot be decrypted (SECRET_KEY changed?)")

    return AIConfig(
        api_key=api_key,
        base_url=env.base_url,
        model=(row.model if row is not None and row.model else env.model),
        timeout_seconds=env.timeout_seconds,
        max_completion_tokens=env.max_completion_tokens,
        daily_limit_per_user=(
            row.daily_limit_per_user
            if row is not None and row.daily_limit_per_user is not None
            else env.daily_limit_per_user
        ),
        switched_on=row.enabled if row is not None else True,
        key_source=source,
        key_hint=hint,
        key_unreadable=unreadable,
    )


def _month_start(now: datetime) -> datetime:
    return datetime(now.year, now.month, 1, tzinfo=UTC)


async def _usage(session: AsyncSession, since: datetime) -> tuple[int, int, Decimal]:
    row = (
        await session.execute(
            select(
                func.count(AIReview.id),
                func.count(AIReview.id).filter(AIReview.status == "failed"),
                func.coalesce(func.sum(AIReview.cost_rub), 0),
            ).where(AIReview.created_at >= since, AIReview.status != "skipped")
        )
    ).one()
    return int(row[0]), int(row[1]), Decimal(row[2] or 0).quantize(Decimal("0.01"))


async def admin_view(session: AsyncSession) -> AIAdminSettings:
    cfg = await load_ai_config(session)
    row = await get_row(session)
    now = datetime.now(UTC)
    day = datetime.combine(now.date(), time.min, tzinfo=UTC)
    today, failed_today, cost_today = await _usage(session, day)
    month, _, cost_month = await _usage(session, _month_start(now))
    env = settings.ai
    return AIAdminSettings(
        enabled=cfg.switched_on,
        effective_enabled=cfg.enabled,
        model=cfg.model,
        daily_limit_per_user=cfg.daily_limit_per_user,
        key_set=bool(cfg.api_key),
        key_source=cfg.key_source,
        key_hint=cfg.key_hint,
        key_unreadable=cfg.key_unreadable,
        env_key_set=bool(env.api_key.get_secret_value().strip()),
        env_model=env.model,
        env_daily_limit=env.daily_limit_per_user,
        models=[
            AIModelOption(id=m, price_in_rub=p[0], price_out_rub=p[1])
            for m, p in MODEL_PRICES_RUB.items()
        ],
        usage=AIUsage(
            today_reviews=today,
            today_failed=failed_today,
            today_cost_rub=cost_today,
            month_reviews=month,
            month_cost_rub=cost_month,
        ),
        updated_at=row.updated_at if row is not None else None,
    )


async def update_settings(
    session: AsyncSession, user: User, body: AIAdminSettingsUpdate
) -> dict[str, object]:
    """Применяет изменения; возвращает безопасный diff для аудита (без ключа)."""
    row = await get_row(session)
    if row is None:
        row = AISettingsRow(id=1, enabled=True)
        session.add(row)
    sent = body.model_fields_set
    diff: dict[str, object] = {}
    if "enabled" in sent and body.enabled is not None:
        row.enabled = body.enabled
        diff["enabled"] = body.enabled
    if "model" in sent:
        row.model = body.model
        diff["model"] = body.model
    if "daily_limit_per_user" in sent:
        row.daily_limit_per_user = body.daily_limit_per_user
        diff["daily_limit_per_user"] = body.daily_limit_per_user
    if body.clear_api_key:
        row.api_key_encrypted = None
        row.api_key_hint = None
        diff["api_key"] = "cleared"
    elif body.api_key:
        row.api_key_encrypted = encrypt_key(body.api_key)
        row.api_key_hint = key_hint(body.api_key)
        diff["api_key"] = "replaced"
    row.updated_by = user.id
    await session.flush()
    return diff


_STATUS_MESSAGES = {
    401: "Ключ не принят провайдером: проверьте, что он скопирован целиком",
    403: "Ключ не принят провайдером: проверьте, что он скопирован целиком",
    402: "Недостаточно средств на балансе ProxyAPI",
    404: "Провайдер не знает такую модель или адрес API",
    429: "Провайдер ограничил частоту запросов, попробуйте через минуту",
}


async def check_connection(
    session: AsyncSession, client: httpx.AsyncClient, api_key: str | None, model: str | None
) -> AITestResult:
    """Короткий запрос к провайдеру: проверяет ключ, баланс и модель. Лимиты не расходует."""
    cfg = await load_ai_config(session)
    key = (api_key or "").strip() or cfg.api_key
    use_model = model or cfg.model
    if not key:
        return AITestResult(ok=False, model=use_model, message="Ключ не задан")
    if not is_header_safe_key(key):
        # Схема запроса такой ключ не пропустит; сюда попадает ключ из окружения или старой строки БД
        return AITestResult(
            ok=False,
            model=use_model,
            message="Ключ содержит недопустимые символы: введите его заново",
        )
    try:
        response = await client.post(
            f"{cfg.base_url.rstrip('/')}/chat/completions",
            json={
                "model": use_model,
                "messages": [{"role": "user", "content": "Ответь одним словом: ok"}],
                "max_completion_tokens": 300,
            },
            headers={"Authorization": f"Bearer {key}"},
            timeout=cfg.timeout_seconds,
        )
    except httpx.HTTPError as e:
        log.warning(f"AI settings test: provider request failed: {type(e).__name__}")
        return AITestResult(ok=False, model=use_model, message="Не удалось связаться с провайдером")
    if response.status_code == 200:
        return AITestResult(ok=True, model=use_model, message="Ключ работает, модель отвечает")
    log.warning(f"AI settings test: provider HTTP {response.status_code}: {response.text[:300]}")
    message = _STATUS_MESSAGES.get(
        response.status_code, f"Провайдер ответил ошибкой HTTP {response.status_code}"
    )
    return AITestResult(ok=False, model=use_model, message=message)
