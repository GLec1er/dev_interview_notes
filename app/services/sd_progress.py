"""Прогресс глав System Design симулятора: одна строка на пользователя и главу."""

import json
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import DomainValidationError
from app.db.models.auth import User
from app.db.models.sd_progress import SdProgress
from app.schemas.sd_progress import (
    SD_STATE_MAX_BYTES,
    SdProgressItem,
    SdProgressResponse,
)


def _int(v: Any) -> int:
    return v if isinstance(v, int) and not isinstance(v, bool) and v >= 0 else 0


def _done(v: Any) -> int:
    """Пройденные шаги: число (lab.js в iframe) или {id шага: true} (React-лаба)."""
    if isinstance(v, dict):
        return sum(1 for x in v.values() if x is True)
    return _int(v)


async def list_progress(session: AsyncSession, user: User) -> list[SdProgressItem]:
    """Начатые главы пользователя, свежие сверху. step и done берутся из состояния, которое пишет lab.js."""
    rows = await session.scalars(
        select(SdProgress)
        .where(SdProgress.user_id == user.id)
        .order_by(SdProgress.updated_at.desc())
    )
    return [
        SdProgressItem(
            chapter=r.chapter,
            step=_int(r.state.get("step")),
            done=_done(r.state.get("done")),
            updated_at=r.updated_at,
        )
        for r in rows
    ]


async def get_progress(session: AsyncSession, user: User, chapter: str) -> SdProgressResponse:
    row = await session.scalar(
        select(SdProgress).where(SdProgress.user_id == user.id, SdProgress.chapter == chapter)
    )
    if row is None:
        return SdProgressResponse(chapter=chapter, state=None, updated_at=None)
    return SdProgressResponse(chapter=chapter, state=row.state, updated_at=row.updated_at)


async def save_progress(
    session: AsyncSession, user: User, chapter: str, state: dict[str, Any]
) -> SdProgressResponse:
    if len(json.dumps(state, ensure_ascii=False).encode()) > SD_STATE_MAX_BYTES:
        raise DomainValidationError(f"Состояние главы больше {SD_STATE_MAX_BYTES // 1024} КБ")
    now = datetime.now(timezone.utc)
    stmt = pg_insert(SdProgress).values(
        user_id=user.id, chapter=chapter, state=state, updated_at=now
    )
    await session.execute(
        stmt.on_conflict_do_update(
            index_elements=[SdProgress.user_id, SdProgress.chapter],
            set_={"state": stmt.excluded.state, "updated_at": stmt.excluded.updated_at},
        )
    )
    return SdProgressResponse(chapter=chapter, state=state, updated_at=now)
