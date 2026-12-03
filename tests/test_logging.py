"""Логи: JSON в prod, request_id в каждой строке, маскировка email (T1.8)."""

import json
import logging
import re

import pytest
from loguru import logger

from app.core.loggers import configure_logger, mask_email

ANSI = re.compile(r"\x1b\[[0-9;]*m")


@pytest.fixture
def restore_logging():
    yield
    logger.remove()
    logging.getLogger().handlers = []


def test_mask_email_hides_local_part():
    assert mask_email("login ivan.petrov@mail.ru failed") == "login i***@mail.ru failed"
    assert mask_email("no emails here") == "no emails here"
    assert mask_email("a@b.co, second.user@example.com") == "a***@b.co, s***@example.com"


def test_json_logs_have_request_id_no_ansi_and_masked_email(capsys, restore_logging):
    configure_logger(level="INFO", json_logs=True)
    with logger.contextualize(request_id="req-123"):
        logger.info("user ivan@mail.ru logged in")
    logger.info("outside request")
    logger.complete()
    lines = [ln for ln in capsys.readouterr().out.splitlines() if ln.strip()]
    records = [json.loads(ln) for ln in lines]
    inside = next(r for r in records if "logged in" in r["record"]["message"])
    assert inside["record"]["extra"]["request_id"] == "req-123"
    assert "ivan@" not in inside["text"]
    assert "i***@mail.ru" in inside["record"]["message"]
    # email не должен попадать ни в одно поле JSON (в loguru 0.8 есть ещё record.template)
    assert not any("ivan@mail.ru" in ln for ln in lines)
    outside = next(r for r in records if r["record"]["message"] == "outside request")
    assert outside["record"]["extra"]["request_id"] == "-"
    assert not any(ANSI.search(ln) for ln in lines)


def test_debug_is_not_emitted_at_info_level(capsys, restore_logging):
    configure_logger(level="INFO", json_logs=True)
    logger.debug("secret debug detail")
    logger.info("visible")
    logger.complete()
    out = capsys.readouterr().out
    assert "secret debug detail" not in out
    assert "visible" in out


def test_stdlib_logging_is_routed_through_loguru(capsys, restore_logging):
    configure_logger(level="INFO", json_logs=True)
    logging.getLogger("uvicorn.error").warning("from uvicorn for a@b.com")
    logger.complete()
    out = capsys.readouterr().out
    assert "from uvicorn" in out
    assert "a@b.com" not in out


def test_production_never_logs_debug(monkeypatch, capsys, restore_logging):
    from app.core.configs import settings

    monkeypatch.setattr(type(settings), "is_production", property(lambda self: True))
    configure_logger(level="DEBUG")
    logger.debug("hidden")
    logger.complete()
    assert "hidden" not in capsys.readouterr().out


async def test_access_log_has_duration_and_request_id(client, capsys, restore_logging):
    configure_logger(level="INFO", json_logs=True)
    r = await client.get("/health/live", headers={"X-Request-ID": "trace-0001-xyz"})
    logger.complete()
    assert r.status_code == 200
    records = [json.loads(ln) for ln in capsys.readouterr().out.splitlines() if ln.strip()]
    access = next(x for x in records if x["record"]["extra"].get("path") == "/health/live")
    extra = access["record"]["extra"]
    assert extra["request_id"] == "trace-0001-xyz"
    assert extra["status"] == 200
    assert extra["duration_ms"] >= 0


def test_sql_parameters_are_hidden_in_engine():
    from app.db.database import engine

    assert engine.sync_engine.hide_parameters is True
    assert engine.echo is False
