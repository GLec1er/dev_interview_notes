from datetime import datetime

from sqlalchemy import TIMESTAMP, ForeignKey, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.models.base import Base


class RoadmapLinkMark(Base):
    """Ручная отметка «пройдено» у шага роадмапа, который ведёт в раздел приложения.

    Ключ — сама ссылка шага (``/system-design/ch7``), а не id шага: импорт контента
    пересоздаёт шаги, а ссылка стабильна, поэтому отметка переживает правку роадмапа.
    """

    __tablename__ = "roadmap_link_marks"

    user_id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
        comment="ID пользователя",
    )
    link: Mapped[str] = mapped_column(String(255), primary_key=True, comment="Ссылка шага роадмапа")
    created_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True),
        server_default=func.now(),
        nullable=False,
        comment="Когда отмечено",
    )
