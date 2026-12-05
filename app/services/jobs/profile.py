"""Ответы подбора: география, формат и направления, которые лента применяет по умолчанию."""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.auth import User
from app.db.models.jobs import JobPreference
from app.schemas.jobs import MatchProfile, MatchProfileOut


def _parse(raw: dict | None) -> MatchProfile:
    try:
        return MatchProfile.model_validate(raw or {})
    except ValueError:  # старый или битый JSON не должен ломать ленту
        return MatchProfile()


async def load(session: AsyncSession, user: User) -> MatchProfile:
    row = await session.get(JobPreference, user.id)
    return _parse(row.profile if row else None)


async def get_profile(session: AsyncSession, user: User) -> MatchProfileOut:
    row = await session.get(JobPreference, user.id)
    if row is None:
        return MatchProfileOut(onboarded=False, updated_at=None)
    return MatchProfileOut(
        **_parse(row.profile).model_dump(),
        onboarded=row.onboarded_at is not None,
        updated_at=row.updated_at if row.onboarded_at else None,
    )


async def save_profile(session: AsyncSession, user: User, data: MatchProfile) -> MatchProfileOut:
    """Сохраняет ответы и отмечает знакомство пройденным (пустые ответы — «пропустил»)."""
    row = await session.get(JobPreference, user.id)
    if row is None:
        row = JobPreference(user_id=user.id, auto_queue=False)
        session.add(row)
    row.profile = data.model_dump(exclude_defaults=True)
    row.onboarded_at = row.onboarded_at or datetime.now(UTC)
    await session.flush()
    await session.refresh(row)
    return await get_profile(session, user)
