"""Печатает OpenAPI-схему приложения (источник для сгенерированных типов фронтенда).

    poetry run python scripts/dump_openapi.py > frontend/openapi.json
"""

import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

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

from app.core.main import create_app  # noqa: E402

json.dump(create_app().openapi(), sys.stdout, ensure_ascii=False, indent=2, sort_keys=True)
sys.stdout.write("\n")
