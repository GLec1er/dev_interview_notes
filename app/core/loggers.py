"""Логирование (loguru).

* dev: цветной человекочитаемый вывод в stdout;
* prod: JSON-строки в stdout (``serialize=True``, ``enqueue=True``), без цветов и без файлов —
  сбором логов занимается Docker;
* уровень берётся из ``LOG_LEVEL``; в production DEBUG недоступен;
* ``request_id`` подставляется в каждую строку (``logger.contextualize`` в middleware);
* email-адреса в сообщениях маскируются (``a***@example.com``);
* стандартный ``logging`` (uvicorn, sqlalchemy) перенаправляется в loguru.

Побочных эффектов при импорте нет: ``configure_logger`` вызывается из lifespan.
"""

import logging
import re
import sys

from loguru import logger

EMAIL_RE = re.compile(r"([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})")

DEV_FORMAT = (
    "<green>{time:HH:mm:ss}</green> | <level>{level: <8}</level> | "
    "<cyan>{extra[request_id]}</cyan> | <cyan>{name}</cyan>:<cyan>{line}</cyan> - "
    "<level>{message}</level>"
)


def mask_email(text: str) -> str:
    return EMAIL_RE.sub(lambda m: f"{m.group(1)}***@{m.group(2)}", text)


def _patcher(record) -> None:
    record["message"] = mask_email(record["message"])
    # loguru >= 0.8 хранит ещё и исходный текст в record["template"] и пишет его в JSON (serialize=True)
    if "template" in record:
        record["template"] = mask_email(record["template"])
    record["extra"].setdefault("request_id", "-")


class InterceptHandler(logging.Handler):
    """Перенаправляет записи стандартного logging в loguru."""

    def emit(self, record: logging.LogRecord) -> None:
        try:
            level = logger.level(record.levelname).name
        except ValueError:
            level = record.levelno
        frame, depth = logging.currentframe(), 2
        while frame and frame.f_code.co_filename == logging.__file__:
            frame = frame.f_back
            depth += 1
        logger.opt(depth=depth, exception=record.exc_info).log(level, record.getMessage())


def configure_logger(level: str | None = None, json_logs: bool | None = None):
    """Настроить sinks. Параметры по умолчанию берутся из настроек приложения."""
    from app.core.configs import settings

    effective = (level or settings.app.log_level).upper()
    if settings.is_production and effective == "DEBUG":
        effective = "INFO"
    use_json = settings.is_production if json_logs is None else json_logs

    logger.remove()
    logger.configure(patcher=_patcher, extra={"request_id": "-"})
    if use_json:
        logger.add(sys.stdout, level=effective, serialize=True, enqueue=True, colorize=False)
    else:
        logger.add(sys.stdout, level=effective, format=DEV_FORMAT, colorize=True)

    logging.basicConfig(handlers=[InterceptHandler()], level=0, force=True)
    for name in ("uvicorn", "uvicorn.error", "sqlalchemy.engine", "sqlalchemy.pool"):
        lg = logging.getLogger(name)
        lg.handlers = [InterceptHandler()]
        lg.disabled = False  # alembic fileConfig мог отключить существующие логгеры
        lg.propagate = False
    # uvicorn.access отключаем: access-лог с длительностью пишет RequestIdMiddleware
    logging.getLogger("uvicorn.access").handlers = []
    logging.getLogger("uvicorn.access").propagate = False
    logging.getLogger("sqlalchemy.engine").setLevel(logging.WARNING)
    return logger


log = logger
