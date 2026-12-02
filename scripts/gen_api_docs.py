"""Генерирует таблицу эндпоинтов для docs/api.md из реальных роутов (OpenAPI + зависимости).

poetry run python scripts/gen_api_docs.py          # обновить docs/api.md
poetry run python scripts/gen_api_docs.py --check  # CI: код и документация совпадают
"""

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
for key, value in {
    "SMTP_SERVER": "x",
    "SMTP_PORT": "465",
    "SMTP_USER": "x",
    "SMTP_PASSWORD": "x",
    "SENDER_EMAIL": "a@example.com",
    "SENDER_NAME": "x",
    "PASSWORD_RESET_EXPIRE_MINUTES": "30",
    "FRONTEND_BASE_URL": "http://localhost",
}.items():
    os.environ.setdefault(key, value)

START, END = "<!-- endpoints:start -->", "<!-- endpoints:end -->"
DOC = ROOT / "docs" / "api.md"


def _walk(dependant):
    for dep in dependant.dependencies:
        yield dep
        yield from _walk(dep.dependant) if hasattr(dep, "dependant") else _walk(dep)


def access_of(route) -> str:
    from app.db.models.auth import UserRole
    from app.services.auth import get_current_active_user

    role = None
    authenticated = False
    for dep in _walk(route.dependant):
        call = getattr(dep, "call", None)
        if call is get_current_active_user:
            authenticated = True
        if getattr(call, "access_role", None) == UserRole.ADMIN:
            role = UserRole.ADMIN
    if role == UserRole.ADMIN:
        return "Admin"
    return "Authenticated" if authenticated else "Public"


def build_table() -> str:
    from fastapi.routing import APIRoute

    from app.core.main import ROUTERS

    rows = []
    for router in ROUTERS:
        for route in router.routes:
            if not isinstance(route, APIRoute):
                continue
            for method in sorted(route.methods - {"HEAD", "OPTIONS"}):
                summary = (route.description or route.summary or route.name).splitlines()[0]
                path = route.path.removeprefix("/api/v1")
                rows.append(
                    (
                        path.split("/")[1] if "/" in path else path,
                        method,
                        path,
                        access_of(route),
                        summary,
                    )
                )
    lines = ["| Method | Endpoint | Access | Description |", "| --- | --- | --- | --- |"]
    for _, method, path, access, summary in rows:
        lines.append(f"| `{method}` | `{path}` | {access} | {summary} |")
    return "\n".join(lines)


def render(doc: str, table: str) -> str:
    head, rest = doc.split(START, 1)
    _, tail = rest.split(END, 1)
    return f"{head}{START}\n{table}\n{END}{tail}"


def main() -> int:
    doc = DOC.read_text(encoding="utf-8")
    updated = render(doc, build_table())
    if "--check" in sys.argv:
        if updated != doc:
            print("docs/api.md устарел: запустите poetry run python scripts/gen_api_docs.py")
            return 1
        return 0
    DOC.write_text(updated, encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
