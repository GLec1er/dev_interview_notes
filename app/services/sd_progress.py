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
from app.schemas.sd_progress import SD_STATE_MAX_BYTES, SdProgressResponse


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
