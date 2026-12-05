from datetime import datetime

from sqlalchemy import TIMESTAMP, ForeignKey, String, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.models.base import Base


class SdProgress(Base):
    """Прогресс главы System Design симулятора: то, что lab.js хранит в localStorage.

    ``state`` сервер не разбирает: формат принадлежит симулятору (lab.js сам чистит
    устаревшие поля при загрузке). Одна строка на пользователя и главу.
    """

    __tablename__ = "sd_progress"

    user_id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
        comment="ID пользователя",
    )
    chapter: Mapped[str] = mapped_column(
        String(16), primary_key=True, comment="Глава симулятора: ch1…chN"
    )
    state: Mapped[dict] = mapped_column(JSONB, nullable=False, comment="Состояние главы из lab.js")
    updated_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True),
        server_default=func.now(),
        nullable=False,
        comment="Когда состояние сохранено",
    )
