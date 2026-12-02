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


def test_content_migration_keeps_manual_questions_admin_and_importer_adopts_by_slug(
    alembic_runner, alembic_engine, tmp_path, monkeypatch
):
    """Ручной вопрос (created_by NULL) без пары в content/ остаётся admin, парный slug усыновляется."""
    import asyncio

    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

    from app.content import importer
    from app.content.loader import load_content
    from tests.test_content_import import make_catalog

    alembic_runner.migrate_up_before("d3e8f1a64c27")
    catid = str(uuid.uuid4())
    manual, paired = str(uuid.uuid4()), str(uuid.uuid4())
    with alembic_engine.begin() as c:
        c.execute(
            text(
                "INSERT INTO categories (id, name, slug, is_active) VALUES (:i,'Py','python',true)"
            ),
            {"i": catid},
        )
        for qid, slug in ((manual, "manual-only"), (paired, "gil")):
            c.execute(
                text(
                    "INSERT INTO questions (id, title, slug, content, difficulty, is_published, "
                    "category_id) VALUES (:i,:s,:s,'[]','EASY',true,:cat)"
                ),
                {"i": qid, "s": slug, "cat": catid},
            )
            c.execute(
                text(
                    "INSERT INTO answers (id, question_id, content, is_published) "
                    "VALUES (gen_random_uuid(), :q, '[]', true)"
                ),
                {"q": qid},
            )
    alembic_runner.migrate_up_to("heads")
    with alembic_engine.connect() as c:
        sources = dict(c.execute(text("SELECT slug, source FROM questions")).all())
        answer_sources = {r[0] for r in c.execute(text("SELECT source FROM answers")).all()}
    assert sources == {"manual-only": "admin", "gil": "admin"}
    assert answer_sources == {"admin"}

    async_url = str(alembic_engine.url.render_as_string(hide_password=False)).replace(
        "+psycopg", "+asyncpg"
    )

    async def run_import():
        eng = create_async_engine(async_url)
        monkeypatch.setattr(
            importer, "AsyncSessionFactory", async_sessionmaker(eng, expire_on_commit=False)
        )
        try:
            return await importer.apply_content(load_content(make_catalog(tmp_path)))
        finally:
            await eng.dispose()

    stats = asyncio.run(run_import())
    assert stats["questions"]["adopted"] == 1
    assert stats["adopted_slugs"]["questions"] == ["gil"]
    with alembic_engine.connect() as c:
        sources = dict(c.execute(text("SELECT slug, source FROM questions")).all())
    assert sources["manual-only"] == "admin"
    assert sources["gil"] == "content"


def test_migration_backfills_position_from_roadmaps(alembic_runner, alembic_engine):
    alembic_runner.migrate_up_before("f5a3c8d27b61")
    cat, rm = str(uuid.uuid4()), str(uuid.uuid4())
    q = {k: str(uuid.uuid4()) for k in "abcd"}
    with alembic_engine.begin() as c:
        c.execute(
            text("INSERT INTO categories (id, name, slug, is_active) VALUES (:i,'c','c',true)"),
            {"i": cat},
        )
        # created_at задаёт порядок «вне роадмапа»: d раньше b
        for key, ts in (("a", 1), ("b", 3), ("c", 2), ("d", 0)):
            c.execute(
                text(
                    "INSERT INTO questions (id, title, slug, content, difficulty, is_published, "
                    "category_id, created_at) VALUES (:i,:s,:s,'[]','EASY',true,:cat,"
                    "now() + make_interval(secs => :ts))"
                ),
                {"i": q[key], "s": key, "cat": cat, "ts": ts},
            )
        c.execute(
            text(
                "INSERT INTO roadmaps (id, title, slug, profession, is_active) "
                "VALUES (:i,'r','r','p',true)"
            ),
            {"i": rm},
        )
        # шаг 1: [c, a]; в шаге 2 лежат невалидные значения, которые миграция не должна ронять
        for order, ids in ((1, [q["c"], q["a"]]), (2, ["not-a-uuid", 5])):
            c.execute(
                text(
                    'INSERT INTO roadmap_items (id, roadmap_id, category_id, question_ids, "order") '
                    "VALUES (gen_random_uuid(), :r, :c, CAST(:ids AS jsonb), :o)"
                ),
                {"r": rm, "c": cat, "ids": __import__("json").dumps(ids), "o": order},
            )
    alembic_runner.migrate_up_one()
    with alembic_engine.connect() as c:
        pos = dict(c.execute(text("SELECT slug, position FROM questions")).all())
    # c, a — по роадмапу; затем d, b по created_at
    assert pos == {"c": 1, "a": 2, "d": 3, "b": 4}


def test_migration_downgrade_drops_column(alembic_runner, alembic_engine):
    alembic_runner.migrate_up_to("f5a3c8d27b61")
    alembic_runner.migrate_down_one()
    with alembic_engine.connect() as c:
        cols = {
            r[0]
            for r in c.execute(
                text(
                    "SELECT column_name FROM information_schema.columns "
                    "WHERE table_name='questions'"
                )
            )
        }
    assert "position" not in cols
    alembic_runner.migrate_up_one()
