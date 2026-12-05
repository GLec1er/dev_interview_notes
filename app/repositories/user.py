from datetime import datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy import func, or_, select, update
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import undefer

from app.core.auth import SecurityUtils
from app.core.configs import settings
from app.core.errors import ConflictError
from app.core.loggers import log
from app.db.models.auth import User
from app.repositories.base import BaseRepository
from app.schemas.user import UserCreate, UserUpdate


class UserRepository(
    BaseRepository[
        User,  # Модель пользователя
        UserCreate,  # Схема создания пользователя
        UserUpdate,  # Схема обновления пользователя
    ]
):
    """Репозиторий для работы с пользователями."""

    def __init__(self, session: AsyncSession):
        super().__init__(User, session)
        self.security = SecurityUtils()

    async def create(
        self,
        user_data: UserCreate,
    ) -> User:
        """Создать нового пользователя."""
        try:
            # Хешируем пароль перед сохранением
            hashed_password = await self.security.aget_password_hash(user_data.password)
            # Пароль подменяется хешем в extra_data; открытый пароль в БД не попадает
            return await super().create(user_data, password=hashed_password)

        except IntegrityError as e:
            log.error(f"❌ Ошибка уникальности при создании пользователя: {e}")
            await self.session.rollback()
            raise ConflictError("Email уже существует")
        except SQLAlchemyError as e:
            log.error(f"❌ Ошибка БД при создании пользователя: {e}")
            await self.session.rollback()
            raise

    async def get_for_login(self, email: str) -> User | None:
        """Активный пользователь по email вместе с хешем пароля (единственный запрос с ним)."""
        result = await self.session.execute(
            select(User)
            .where(User.email == email, User.is_active.is_(True))
            .options(undefer(User.password))
        )
        return result.scalar_one_or_none()

    async def increment_failed_login_attempts(self, user_id: UUID) -> tuple[int, datetime | None]:
        """
        Атомарно увеличивает failed_login_attempts и возвращает:
        - текущее значение попыток
        - locked_until (если превышен лимит → блокировка)
        """
        try:
            current_time = datetime.now(timezone.utc)

            # ПЕРВЫЙ UPDATE: увеличиваем счетчик
            stmt = (
                update(User)
                .where(User.id == user_id)
                .where(or_(User.locked_until.is_(None), User.locked_until <= current_time))
                .values(failed_login_attempts=User.failed_login_attempts + 1, updated_at=func.now())
                .returning(User.failed_login_attempts, User.locked_until)
            )
            result = await self.session.execute(stmt)
            await self.session.flush()  # ← Важно: сохраняем изменения
            await self.session.flush()

            row = result.fetchone()

            if not row:
                # Пользователь уже заблокирован
                user = await self.get(user_id)
                if user:
                    return user.failed_login_attempts, user.locked_until
                raise ValueError("User not found")

            attempts, locked_until = row

            # ВТОРОЙ UPDATE: блокируем если нужно
            if attempts >= settings.auth.max_failed_attempts:
                lock_time = datetime.now(timezone.utc) + timedelta(
                    minutes=settings.auth.lock_duration_minutes
                )
                lock_stmt = (
                    update(User)
                    .where(User.id == user_id)
                    .where(User.failed_login_attempts >= settings.auth.max_failed_attempts)
                    .values(locked_until=lock_time, updated_at=func.now())
                    .returning(User.locked_until)
                )
                lock_result = await self.session.execute(lock_stmt)
                await self.session.flush()  # ← Важно: сохраняем изменения
                await self.session.flush()

                lock_row = lock_result.fetchone()
                if lock_row:
                    locked_until = lock_row[0]

            return attempts, locked_until

        except SQLAlchemyError as e:
            await self.session.rollback()
            log.error(f"❌ Ошибка при увеличении попыток входа: {e}")
            raise

    async def reset_failed_login_attempts(self, user_id: UUID) -> None:
        """Сбросить счётчик и снять блокировку (если есть)."""
        try:
            stmt = (
                update(User)
                .where(User.id == user_id)
                .values(failed_login_attempts=0, locked_until=None, updated_at=func.now())
            )
            await self.session.execute(stmt)
            await self.session.flush()
            await self.session.flush()
            log.debug(f"🔄 Счётчик попыток сброшен для пользователя: {user_id}")
        except SQLAlchemyError as e:
            await self.session.rollback()
            log.error(f"❌ Ошибка при сбросе попыток: {e}")
            raise

    async def unlock_user_if_expired(self, user_id: UUID) -> bool:
        """
        Разблокировать пользователя, если блокировка истекла.
        Возвращает True, если разблокировка произошла.
        """
        try:
            current_time = datetime.now(timezone.utc)
            stmt = (
                update(User)
                .where(User.id == user_id)
                .where(User.locked_until.isnot(None))
                .where(User.locked_until <= current_time)
                .values(locked_until=None, failed_login_attempts=0, updated_at=func.now())
            )
            result = await self.session.execute(stmt)
            rows_updated = result.rowcount
            if rows_updated:
                log.info(f"🔓 Автоматическая разблокировка: {user_id}")
            return rows_updated > 0
        except SQLAlchemyError as e:
            log.error(f"❌ Ошибка при разблокировке: {e}")
            return False

    async def update_last_login(self, user_id: UUID, ip: str | None = None) -> None:
        """Обновить время последнего входа (и последней активности)."""
        stmt = (
            update(User)
            .where(User.id == user_id)
            .values(last_login=func.now(), last_seen_at=func.now(), last_seen_ip=ip)
        )
        await self.session.execute(stmt)
        await self.session.flush()
        await self.session.flush()
        log.debug(f"🔄 Время входа обновлено для пользователя: {user_id}")

    async def rehash_password(self, user_id: UUID, hashed_password: str) -> None:
        """Заменить хеш на актуальный без отзыва токенов; коммит — в вызывающем коде."""
        await self.session.execute(
            update(User).where(User.id == user_id).values(password=hashed_password)
        )

    async def set_password_no_commit(self, user_id: UUID, hashed_password: str) -> None:
        """Сменить пароль и отозвать выданные токены; коммитит вызывающий."""
        await self.session.execute(
            update(User)
            .where(User.id == user_id)
            .values(
                password=hashed_password,
                updated_at=func.now(),
                token_version=User.token_version + 1,
                failed_login_attempts=0,
                locked_until=None,
            )
        )

    async def update_password(self, user_id: UUID, hashed_password: str) -> None:
        """
        Обновить пароль пользователя.

        Args:
            user_id: ID пользователя
            hashed_password: Хешированный пароль
        """
        try:
            stmt = (
                update(User)
                .where(User.id == user_id)
                .values(
                    password=hashed_password,
                    updated_at=func.now(),
                    # Старые токены перестают действовать
                    token_version=User.token_version + 1,
                    # Сбрасываем попытки входа при изменении пароля
                    failed_login_attempts=0,
                    locked_until=None,
                )
            )
            await self.session.execute(stmt)
            await self.session.flush()
            await self.session.flush()
            log.info(f"✅ Пароль обновлен для пользователя: {user_id}")

        except SQLAlchemyError as e:
            await self.session.rollback()
            log.error(f"❌ Ошибка при обновлении пароля: {e}")
            raise

    # ------------------------------------------------------------------ 2FA и сессии
    async def get_totp_secret(self, user_id: UUID) -> str | None:
        """Зашифрованный секрет TOTP (колонка deferred, читается только здесь)."""
        return await self.session.scalar(
            select(User.totp_secret_encrypted).where(User.id == user_id)
        )

    async def set_totp_last_step(self, user_id: UUID, step: int) -> None:
        await self.session.execute(
            update(User)
            .where(User.id == user_id)
            .values(totp_last_step=step, updated_at=User.updated_at)
        )

    async def set_totp(
        self, user_id: UUID, encrypted_secret: str | None, enabled_at: datetime | None
    ) -> None:
        """Сохранить или сбросить секрет 2FA (сессии отзывает вызывающий)."""
        values: dict = {
            "totp_secret_encrypted": encrypted_secret,
            "totp_enabled_at": enabled_at,
            "totp_last_step": None,
            "updated_at": func.now(),
        }
        await self.session.execute(update(User).where(User.id == user_id).values(**values))

    async def revoke_sessions(self, user_id: UUID) -> int:
        """Инвалидировать все выданные токены пользователя; вернуть новый token_version."""
        return await self.session.scalar(
            update(User)
            .where(User.id == user_id)
            .values(token_version=User.token_version + 1, updated_at=func.now())
            .returning(User.token_version)
        )

    async def unlock(self, user_id: UUID) -> None:
        await self.session.execute(
            update(User)
            .where(User.id == user_id)
            .values(failed_login_attempts=0, locked_until=None, updated_at=func.now())
        )
