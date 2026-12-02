from sqlalchemy import MetaData
from sqlalchemy.orm import declarative_base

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
