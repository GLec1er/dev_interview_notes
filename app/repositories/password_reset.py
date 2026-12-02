"""Репозиторий одноразовых токенов сброса пароля."""
from datetime import datetime
from typing import Optional
from uuid import UUID

from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.auth import PasswordResetToken


class PasswordResetRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def create(self, user_id: UUID, token_sha256: str, expires_at: datetime) -> None:
        self.session.add(
            PasswordResetToken(
                user_id=user_id,
                token_sha256=token_sha256,
                expires_at=expires_at,
            )
        )
        await self.session.flush()

    async def invalidate_active(self, user_id: UUID, now: datetime) -> None:
        """Гасим ранее выданные неиспользованные токены пользователя."""
        await self.session.execute(
            update(PasswordResetToken)
            .where(
                PasswordResetToken.user_id == user_id,
                PasswordResetToken.used_at.is_(None),
            )
            .values(used_at=now)
        )

    async def consume(self, token_sha256: str, now: datetime) -> Optional[UUID]:
        """Атомарно помечает токен использованным.

        Возвращает user_id, если токен существует, не использован и не истёк;
        иначе None. Один UPDATE ... RETURNING исключает двойное использование.
        """
        result = await self.session.execute(
            update(PasswordResetToken)
            .where(
                PasswordResetToken.token_sha256 == token_sha256,
                PasswordResetToken.used_at.is_(None),
                PasswordResetToken.expires_at > now,
            )
            .values(used_at=now)
            .returning(PasswordResetToken.user_id)
        )
        return result.scalar_one_or_none()
