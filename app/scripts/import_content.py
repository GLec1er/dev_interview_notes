"""Импорт контента из каталога content/ в базу.

Примеры:
    python -m app.scripts.import_content --check
    python -m app.scripts.import_content --run-python
    python -m app.scripts.import_content --run-practice
    python -m app.scripts.import_content --dump-sql /tmp/sql
    python -m app.scripts.import_content --apply --dry-run
    python -m app.scripts.import_content --apply --delete-legacy
"""

from __future__ import annotations

import argparse
import subprocess
import sys
import tempfile
from pathlib import Path

from app.content.loader import CONTENT_DIR, Content, load_content

PYTHON_TIMEOUT = 20


def _runnable(content: Content, lang: str):
    for q in content.questions:
        for part in ("question", "answer"):
            for i, block in enumerate(getattr(q, part)):
                if block.code is not None and block.runnable and block.lang == lang:
                    yield q, part, i, block


def run_python(content: Content) -> int:
    failures = 0
    total = 0
    for q, part, i, block in _runnable(content, "python"):
        total += 1
        where = f"{q.category}/{q.slug} {part}[{i}]"
        with tempfile.TemporaryDirectory() as tmp:
            script = Path(tmp) / "snippet.py"
            script.write_text(block.code, encoding="utf-8")
            try:
                proc = subprocess.run(
                    [sys.executable, str(script)],
                    capture_output=True,
                    text=True,
                    timeout=PYTHON_TIMEOUT,
                    cwd=tmp,
                )
            except subprocess.TimeoutExpired:
                print(f"FAIL {where}: таймаут {PYTHON_TIMEOUT} с")
                failures += 1
                continue
        if proc.returncode != 0:
            print(f"FAIL {where}: код {proc.returncode}\n{proc.stderr.strip()[-800:]}")
            failures += 1
        elif block.expect is not None and proc.stdout.strip() != block.expect.strip():
            print(
                f"FAIL {where}: вывод не совпал\n--- ожидалось\n{block.expect.strip()}\n--- получено\n{proc.stdout.strip()}"
            )
            failures += 1
    print(f"python: {total - failures}/{total} сниппетов прошли")
    return failures


def dump_sql(content: Content, out_dir: Path) -> int:
    out_dir.mkdir(parents=True, exist_ok=True)
    count = 0
    for q, part, i, block in _runnable(content, "sql"):
        (out_dir / f"{q.slug}__{part}_{i}.sql").write_text(block.code, encoding="utf-8")
        if block.expect is not None:
            (out_dir / f"{q.slug}__{part}_{i}.expect").write_text(
                block.expect.strip() + "\n", encoding="utf-8"
            )
        count += 1
    print(f"sql: записано {count} сниппетов в {out_dir}")
    return 0


def print_summary(content: Content) -> None:
    by_cat: dict[str, int] = {}
    companies_with_q: set[str] = set()
    links = 0
    for q in content.questions:
        by_cat[q.category] = by_cat.get(q.category, 0) + 1
        links += len(q.companies)
        companies_with_q.update(c.company for c in q.companies)
    print(
        f"категорий: {len(content.categories)}, компаний: {len(content.companies)}, "
        f"вопросов: {len(content.questions)} {by_cat}, роадмапов: {len(content.roadmaps)}"
    )
    print(f"связей вопрос-компания: {links}, компаний с вопросами: {len(companies_with_q)}")


def main() -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--content-dir", type=Path, default=CONTENT_DIR)
    parser.add_argument("--check", action="store_true", help="проверить файлы без БД")
    parser.add_argument(
        "--run-python", action="store_true", help="выполнить python-сниппеты с runnable: true"
    )
    parser.add_argument(
        "--run-practice",
        action="store_true",
        help="проверить задачи с тестами (practice): эталон проходит все тесты, заготовка — нет",
    )
    parser.add_argument(
        "--dump-sql", type=Path, metavar="DIR", help="выгрузить sql-сниппеты с runnable: true"
    )
    parser.add_argument("--apply", action="store_true", help="записать контент в БД")
    parser.add_argument(
        "--dry-run", action="store_true", help="с --apply: выполнить и откатить транзакцию"
    )
    parser.add_argument(
        "--delete-legacy",
        action="store_true",
        help="с --apply: удалить вопросы с source='content', которых больше нет в content/; печатает список и число затронутых completions/favorites",
    )
    parser.add_argument(
        "--yes", action="store_true", help="с --delete-legacy: не спрашивать подтверждение"
    )
    args = parser.parse_args()

    content = load_content(args.content_dir)
    if content.errors:
        for err in content.errors:
            print(f"ERROR {err}")
        print(f"найдено ошибок: {len(content.errors)}")
        return 1
    print_summary(content)

    failures = 0
    if args.run_python:
        failures += run_python(content)
    if args.run_practice:
        from app.content.practice import run_practice

        failures += run_practice(content)
    if args.dump_sql:
        failures += dump_sql(content, args.dump_sql)
    if args.apply:
        import asyncio

        from app.content.importer import LegacyDeleteAborted, apply_content

        kwargs = {"confirm": None} if args.yes else {}
        try:
            asyncio.run(
                apply_content(
                    content, dry_run=args.dry_run, delete_legacy=args.delete_legacy, **kwargs
                )
            )
        except LegacyDeleteAborted as exc:
            print(exc)
            return 1
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
