FROM python:3.12-slim-bookworm

WORKDIR /app

# Установка зависимостей системы
RUN apt-get update && apt-get install -y \
    gcc \
    postgresql-client \
    && rm -rf /var/lib/apt/lists/*

# Установка Poetry
RUN pip install --no-cache-dir poetry==2.2.1

# Копируем pyproject.toml и poetry.lock: сборка строго по lock
COPY pyproject.toml poetry.lock ./

# Устанавливаем зависимости в виртуальное окружение Poetry и отключаем активацию виртуалки
RUN poetry config virtualenvs.create false \
    && poetry install --only main --no-root --no-interaction --no-ansi

# Копируем исходники
COPY app/ ./app/
COPY content/ ./content/
COPY alembic/ ./alembic/
COPY alembic.ini ./

EXPOSE 8888

CMD ["uvicorn", "app.core.main:app", "--host", "0.0.0.0", "--port", "8888", "--ws", "none"]
