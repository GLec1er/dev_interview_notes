from datetime import datetime

from sqlalchemy import TIMESTAMP, MetaData, String
from sqlalchemy.orm import Mapped, declarative_base, mapped_column

# Имена совпадают с тем, что Postgres выдаёт по умолчанию (``users_pkey``,
# ``questions_category_id_fkey``, ``..._key``), поэтому на уже существующей БД
# переименований не нужно, а новые ограничения получают предсказуемые имена.
NAMING_CONVENTION = {
    "ix": "ix_%(column_0_label)s",
    "uq": "%(table_name)s_%(column_0_name)s_key",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "%(table_name)s_%(column_0_name)s_fkey",
    "pk": "%(table_name)s_pkey",
}

metadata = MetaData(naming_convention=NAMING_CONVENTION)
Base = declarative_base(metadata=metadata)


class ContentManagedMixin:
    """Происхождение записи: 'content' — управляется каталогом content/, 'admin' — создана в админке."""

    source: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="admin",
        server_default="admin",
        comment="content — запись управляется content/, admin — создана вручную",
    )
    content_hash: Mapped[str | None] = mapped_column(
        String(64), nullable=True, comment="sha256 контентной части записи при импорте"
    )
    imported_at: Mapped[datetime | None] = mapped_column(
        TIMESTAMP(timezone=True), nullable=True, comment="Когда запись последний раз менял импорт"
    )
