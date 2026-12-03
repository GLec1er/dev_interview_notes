# syntax=docker/dockerfile:1.7
# Stages: builder -> dev (локальная разработка) / runtime (прод, последняя стадия = цель по умолчанию)
ARG PYTHON_IMAGE=python:3.12-slim-bookworm

FROM ${PYTHON_IMAGE} AS builder
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1 POETRY_NO_INTERACTION=1
WORKDIR /build
COPY pyproject.toml poetry.lock ./
# poetry той же версии, что сгенерировала poetry.lock (её пишет заголовок файла): иначе lock может не пройти проверку.
# poetry живёт отдельно от venv приложения и в финальный образ не попадает.
RUN v="$(sed -n '1s/.*by Poetry \([0-9][0-9.]*\) .*/\1/p' poetry.lock)" && test -n "$v" \
    && python -m venv /opt/poetry && /opt/poetry/bin/pip install "poetry==$v" \
    && python -m venv --without-pip /opt/venv
# Сборка строго по poetry.lock; poetry ставит в активный venv (/opt/venv)
RUN VIRTUAL_ENV=/opt/venv PATH=/opt/venv/bin:$PATH /opt/poetry/bin/poetry install --only main --no-root --no-ansi \
    && find /opt/venv -name '__pycache__' -prune -exec rm -rf {} + \
    && find /opt/venv -type d \( -name tests -o -name test \) -prune -exec rm -rf {} +

FROM ${PYTHON_IMAGE} AS dev
# postgresql-client нужен только dev-compose; в прод-образе его нет
RUN apt-get update && apt-get install -y --no-install-recommends postgresql-client \
    && rm -rf /var/lib/apt/lists/*
ENV PATH=/opt/venv/bin:$PATH PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
COPY --from=builder /opt/venv /opt/venv
WORKDIR /app
COPY app/ ./app/
COPY content/ ./content/
COPY alembic/ ./alembic/
COPY alembic.ini ./
EXPOSE 8888
CMD ["uvicorn", "app.core.main:app", "--host", "0.0.0.0", "--port", "8888", "--ws", "none", "--no-access-log", "--reload"]

FROM ${PYTHON_IMAGE} AS runtime
ENV PATH=/opt/venv/bin:$PATH PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
RUN useradd --system --uid 10001 --create-home --home-dir /home/app app
COPY --from=builder /opt/venv /opt/venv
WORKDIR /app
COPY --chown=app:app app/ ./app/
COPY --chown=app:app content/ ./content/
COPY --chown=app:app alembic/ ./alembic/
COPY --chown=app:app alembic.ini ./
# logs/ нужен текущему файловому sink-у логгера (уйдёт в T1.8)
RUN mkdir -p /app/logs && chown app:app /app /app/logs
USER app
EXPOSE 8888
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8888/health/live', timeout=3)"]
CMD ["uvicorn", "app.core.main:app", "--host", "0.0.0.0", "--port", "8888", "--ws", "none", "--no-access-log"]
