"""Фото профиля: проверка загруженного файла, хранение в user_avatars и ссылка в users.avatar_url."""

import time

from sqlalchemy import delete, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.configs import settings
from app.core.errors import DomainValidationError as ValidationError
from app.db.models.auth import AVATAR_MAX_BYTES, User, UserAvatar


def sniff_image(data: bytes) -> str | None:
    """Тип картинки по сигнатуре файла (заголовку Content-Type от клиента не верим)."""
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def avatar_path(user: User) -> str:
    """Адрес фото; параметр v меняется при каждой загрузке, поэтому кэш можно держать вечно."""
    return f"{settings.app.api_prefix}/users/{user.id}/avatar?v={int(time.time())}"


async def save_avatar(session: AsyncSession, user: User, data: bytes) -> User:
    if not data:
        raise ValidationError("Файл пустой")
    if len(data) > AVATAR_MAX_BYTES:
        raise ValidationError("Фото больше 256 КБ. Выберите файл поменьше")
    content_type = sniff_image(data)
    if content_type is None:
        raise ValidationError("Поддерживаются только JPEG, PNG и WebP")
    stmt = pg_insert(UserAvatar).values(user_id=user.id, content=data, content_type=content_type)
    await session.execute(
        stmt.on_conflict_do_update(
            index_elements=[UserAvatar.user_id],
            set_={
                "content": stmt.excluded.content,
                "content_type": stmt.excluded.content_type,
                "updated_at": stmt.excluded.updated_at,
            },
        )
    )
    url = avatar_path(user)
    await session.execute(update(User).where(User.id == user.id).values(avatar_url=url))
    user.avatar_url = url
    return user


async def remove_avatar(session: AsyncSession, user: User) -> User:
    await session.execute(delete(UserAvatar).where(UserAvatar.user_id == user.id))
    await session.execute(update(User).where(User.id == user.id).values(avatar_url=None))
    user.avatar_url = None
    return user
