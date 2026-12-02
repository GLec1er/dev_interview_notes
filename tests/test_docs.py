"""Документация совпадает с кодом (T1.11)."""

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_api_md_endpoint_table_matches_routes():
    result = subprocess.run(
        [sys.executable, "scripts/gen_api_docs.py", "--check"],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stdout + result.stderr


def test_every_route_has_a_row_in_the_docs():
    from tests.helpers import iter_api_routes

    doc = (ROOT / "docs" / "api.md").read_text(encoding="utf-8")
    for route in iter_api_routes():
        path = route.path.removeprefix("/api/v1")
        for method in route.methods - {"HEAD", "OPTIONS"}:
            assert f"| `{method}` | `{path}` |" in doc, (method, path)


def test_admin_routes_are_documented_as_admin():
    doc = (ROOT / "docs" / "api.md").read_text(encoding="utf-8")
    assert "| `DELETE` | `/users/{user_id}` | Admin |" in doc
    assert "| `GET` | `/roadmaps/` | Public |" in doc
    assert "| `GET` | `/auth/me` | Authenticated |" in doc
