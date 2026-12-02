"""Миграции собирают схему с нуля и совпадают с моделями (T1.3).

Каждый тест работает в собственной пустой БД внутри тестового Postgres.
"""

import os
import uuid

import pytest
from pytest_alembic.tests import (  # noqa: F401  (регистрируют встроенные тесты)
    test_model_definitions_match_ddl,
    test_single_head_revision,
    test_upgrade,
)
from sqlalchemy import create_engine, text

from tests.conftest import TEST_DATABASE_URL

BROKEN_DOWNGRADES = {"bc746442a065", "deff26f838fa"}
ADMIN_URL = TEST_DATABASE_URL.replace("+asyncpg", "+psycopg")


@pytest.fixture
def alembic_engine():
    name = f"mig_{uuid.uuid4().hex[:10]}"
    admin = create_engine(ADMIN_URL, isolation_level="AUTOCOMMIT")
    with admin.connect() as c:
        c.execute(text(f'CREATE DATABASE "{name}"'))
    url = ADMIN_URL.rsplit("/", 1)[0] + f"/{name}"
    engine = create_engine(url)
    yield engine
    engine.dispose()
    with admin.connect() as c:
        c.execute(text(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)'))
    admin.dispose()


@pytest.fixture
def alembic_config():
    from pytest_alembic.config import Config

    # downgrade() этих исторических ревизий использует drop_constraint(None, ...) и не работает
    # (применённые ревизии не правим); новые ревизии обязаны откатываться.
    return Config(config_options={"file": "alembic.ini", "skip_revisions": list(BROKEN_DOWNGRADES)})


def test_new_revisions_round_trip(alembic_runner):
    """Откат ревизий, которые умеют откатываться, и повторный накат."""
    alembic_runner.migrate_up_to("heads")
    revisions = [r for r in alembic_runner.history.revisions if r not in BROKEN_DOWNGRADES]
    # от head вниз до b7c3e51a92f4 включительно (дальше идут ревизии с битым downgrade)
    for rev in reversed(revisions):
        alembic_runner.migrate_down_one()
        if rev == "b7c3e51a92f4":
            break
    alembic_runner.migrate_up_to("heads")


def test_data_migration_b7c3e51a92f4_moves_company_links(alembic_runner, alembic_engine):
    """Данные из questions.company_id переносятся в question_companies."""
    alembic_runner.migrate_up_before("b7c3e51a92f4")
    qid, cid, catid = (str(uuid.uuid4()) for _ in range(3))
    with alembic_engine.begin() as c:
        c.execute(
            text("INSERT INTO categories (id, name, slug, is_active) VALUES (:i,'c','c',true)"),
            {"i": catid},
        )
        c.execute(
            text(
                "INSERT INTO companies (id, name, slug, is_active) VALUES (:i,'Acme','acme',true)"
            ),
            {"i": cid},
        )
        c.execute(
            text(
                "INSERT INTO questions (id, title, slug, content, difficulty, is_published, "
                "category_id, company_id) VALUES (:i,'t','t','[]','EASY',true,:cat,:co)"
            ),
            {"i": qid, "cat": catid, "co": cid},
        )
    alembic_runner.migrate_up_one()
    with alembic_engine.connect() as c:
        rows = c.execute(
            text("SELECT question_id::text, company_id::text FROM question_companies")
        ).all()
    assert rows == [(qid, cid)]
    assert os.environ.get("DB_NAME") is not None
