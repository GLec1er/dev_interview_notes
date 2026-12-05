"""Управление пользователями (админка): защита от самоблокировки и аудит."""

from typing import Any
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, NotFoundError
from app.core.loggers import log
from app.db.models.auth import User, UserRole
from app.repositories.user import UserRepository
from app.utils.search import ESCAPE_CHAR, like_pattern

SORTABLE = ("created_at", "last_seen_at", "last_login", "email")
AUDITED_FIELDS = ("first_name", "last_name", "email", "avatar_url", "is_active", "role")


def _snapshot(user: User) -> dict[str, Any]:
    return {
        k: (v.value if hasattr(v, "value") else v)
        for k in AUDITED_FIELDS
        if (v := getattr(user, k)) is not None or k == "avatar_url"
    }


class UserService:
    def __init__(self, repository: UserRepository):
        self.repository = repository
        self.session: AsyncSession = repository.session

    @classmethod
    def from_session(cls, session: AsyncSession) -> "UserService":
        return cls(UserRepository(session))

    async def list_users(
        self,
        q: str | None = None,
        limit: int = 1000,
        page_number: int = 1,
        sort_by: str = "created_at",
        sort_dir: str = "asc",
        status: str | None = None,
    ) -> tuple[list[User], int]:
        """Пользователи для админки; ``q`` ищет по имени, фамилии и email. Без хеша пароля."""
        conditions = []
        if status == "active":
            conditions.append(User.is_active.is_(True))
        elif status == "blocked":
            conditions.append(User.is_active.is_(False))
        elif status == "locked":
            conditions.append(User.locked_until > func.now())
        elif status == "admins":
            conditions.append(User.role == UserRole.ADMIN)
        elif status == "no_mfa_admins":
            conditions.append(User.role == UserRole.ADMIN)
            conditions.append(User.totp_enabled_at.is_(None))
        if q and q.strip():
            pattern = like_pattern(q)
            conditions.append(
                or_(
                    User.first_name.ilike(pattern, escape=ESCAPE_CHAR),
                    User.last_name.ilike(pattern, escape=ESCAPE_CHAR),
                    User.email.ilike(pattern, escape=ESCAPE_CHAR),
                )
            )
        total = await self.session.scalar(select(func.count()).select_from(User).where(*conditions))
        column = getattr(User, sort_by if sort_by in SORTABLE else "created_at")
        order = (column.desc() if sort_dir == "desc" else column.asc()).nulls_last()
        result = await self.session.execute(
            select(User)
            .where(*conditions)
            .order_by(order, User.id)
            .offset((page_number - 1) * limit)
            .limit(limit)
        )
        return list(result.scalars().all()), total or 0

    async def get_user(self, user_id: UUID) -> User:
        user = await self.repository.get(user_id)
        if not user:
            raise NotFoundError(f"Пользователь с ID {user_id} не найден")
        return user

    async def _other_active_admins(self, excluding: UUID) -> int:
        return (
            await self.session.scalar(
                select(func.count())
                .select_from(User)
                .where(User.role == UserRole.ADMIN, User.is_active.is_(True), User.id != excluding)
            )
            or 0
        )

    async def update_user(
        self, actor: User, user_id: UUID, data: dict[str, Any]
    ) -> tuple[User, dict[str, Any]]:
        """Обновить пользователя. Возвращает (пользователь, diff для журнала аудита)."""
        user = await self.get_user(user_id)
        before = _snapshot(user)

        new_role = data.get("role", user.role)
        new_active = data.get("is_active", user.is_active)
        loses_admin = user.role == UserRole.ADMIN and (
            new_role != UserRole.ADMIN or new_active is False
        )
        if loses_admin:
            if user.id == actor.id:
                raise ConflictError(
                    "Нельзя снять с себя права администратора или заблокировать себя"
                )
            if await self._other_active_admins(user.id) == 0:
                raise ConflictError("Нельзя лишить доступа последнего активного администратора")
        if user.id == actor.id and new_active is False:
            raise ConflictError("Нельзя деактивировать самого себя")

        if "role" in data:
            data = {**data, "is_admin_legacy": data["role"] == UserRole.ADMIN}
        updated = await self.repository.update(user, data)
        after = _snapshot(updated)
        diff = {
            k: {"from": before.get(k), "to": after.get(k)}
            for k in after
            if before.get(k) != after.get(k)
        }
        log.info(f"✅ Пользователь обновлён: {user_id}")
        return updated, diff

    async def delete_user(self, actor: User, user_id: UUID) -> dict[str, Any]:
        user = await self.get_user(user_id)
        if user.id == actor.id:
            raise ConflictError("Нельзя удалить самого себя")
        if (
            user.role == UserRole.ADMIN
            and user.is_active
            and await self._other_active_admins(user.id) == 0
        ):
            raise ConflictError("Нельзя удалить последнего активного администратора")
        snapshot = _snapshot(user)
        await self.repository.delete(user_id)
        log.info(f"✅ Пользователь удалён: {user_id}")
        return {"deleted": snapshot}
