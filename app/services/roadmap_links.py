"""Ручные отметки шагов-ссылок роадмапа (например глав System Design симулятора)."""

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.db.models.auth import User
from app.db.models.question import Roadmap, RoadmapItem
from app.db.models.roadmap_link_mark import RoadmapLinkMark


async def done_links(session: AsyncSession, user: User) -> list[str]:
    rows = await session.scalars(
        select(RoadmapLinkMark.link)
        .where(RoadmapLinkMark.user_id == user.id)
        .order_by(RoadmapLinkMark.link)
    )
    return list(rows)


async def set_link_mark(session: AsyncSession, user: User, link: str, done: bool) -> None:
    """Поставить или снять отметку; ставить можно только ссылку шага активного роадмапа."""
    if done:
        exists = await session.scalar(
            select(RoadmapItem.id)
            .join(Roadmap, Roadmap.id == RoadmapItem.roadmap_id)
            .where(RoadmapItem.link == link, Roadmap.is_active.is_(True))
            .limit(1)
        )
        if exists is None:
            raise NotFoundError("Шаг роадмапа с такой ссылкой не найден")
        await session.execute(
            pg_insert(RoadmapLinkMark)
            .values(user_id=user.id, link=link)
            .on_conflict_do_nothing(index_elements=[RoadmapLinkMark.user_id, RoadmapLinkMark.link])
        )
    else:
        await session.execute(
            delete(RoadmapLinkMark).where(
                RoadmapLinkMark.user_id == user.id, RoadmapLinkMark.link == link
            )
        )
