"""Ошибки источников понятным языком: тип, объяснение, что делать.

Тип выводится из текста ``last_error`` (как его пишет ``collect._classify``), поэтому
работает и для строк, записанных до появления классификатора.
"""

import re
from dataclasses import dataclass
from typing import Literal

Side = Literal["site", "ours", "temporary"]


@dataclass(frozen=True)
class ErrorKind:
    kind: str
    label: str
    hint: str
    side: Side  # site — мешает сайт, ours — правим мы (адрес, парсер), temporary — пройдёт само
    # Повторяется сбор за сбором без шанса пройти само: повод выключить источник
    persistent: bool


KINDS: dict[str, ErrorKind] = {
    k.kind: k
    for k in (
        ErrorKind(
            "timeout",
            "Сайт не ответил вовремя",
            "Таймаут или сайт временно пропущен после серии таймаутов. Обычно проходит само "
            "в следующем сборе; если повторяется — площадка медленная или режет наш IP.",
            "temporary",
            False,
        ),
        ErrorKind(
            "rate_limited",
            "Слишком частые запросы (429)",
            "Площадка ограничила частоту или показала проверку Cloudflare. Сборщик уже "
            "делает паузы и повторы; повторится — снизьте JOBS_COLLECT_WORKERS.",
            "temporary",
            False,
        ),
        ErrorKind(
            "forbidden",
            "Сайт закрыл доступ роботам (403)",
            "Сайт отвечает «доступ запрещён» нашему сборщику: защита от ботов или блок IP "
            "сервера. Со своей стороны не исправить — выключите источник или смотрите "
            "вакансии по ссылке на карьерный сайт.",
            "site",
            True,
        ),
        ErrorKind(
            "not_found",
            "Адрес не найден (404)",
            "Борда компании по этому slug больше нет. Найдите новый адрес на карьерном сайте "
            "и поправьте площадку или slug.",
            "ours",
            True,
        ),
        ErrorKind(
            "bad_request",
            "Площадка отклонила запрос",
            "Ответ 4xx на запрос сборщика. У Workday 422 обычно значит, что тенант закрыт "
            "собственной защитой от ботов (Walmart, Wells Fargo, Northern Trust) или борд "
            "переименован: откройте карьерный сайт — если он работает в браузере, исправить "
            "можно только адрес борда в workday_sources.json, иначе выключите источник.",
            "site",
            True,
        ),
        ErrorKind(
            "empty",
            "0 вакансий, адрес не подтверждён",
            "Площадка ответила пустым списком, и поиск на других площадках компанию не нашёл. "
            "Либо вакансий сейчас нет, либо компания переехала — проверьте карьерный сайт. "
            "Источник не выключается: пустой борд может снова наполниться.",
            "ours",
            False,
        ),
        ErrorKind(
            "server_error",
            "Ошибка на стороне сайта (5xx)",
            "Сайт ответил внутренней ошибкой. Обычно временно.",
            "temporary",
            False,
        ),
        ErrorKind(
            "ssl",
            "Ошибка сертификата",
            "Сайт отдаёт сертификат, которому нельзя доверять (самоподписанный или неполная "
            "цепочка). Со своей стороны чинить небезопасно — выключите источник.",
            "site",
            True,
        ),
        ErrorKind(
            "network",
            "Сетевая ошибка",
            "Соединение сброшено, адрес не резолвится или сервер недоступен.",
            "temporary",
            False,
        ),
        ErrorKind(
            "parser",
            "Формат страницы изменился",
            "Сборщик не смог разобрать ответ: сайт поменял вёрстку или API. Нужна правка "
            "парсера в app/services/jobs/vacpar.",
            "ours",
            True,
        ),
        ErrorKind(
            "other",
            "Другая ошибка",
            "Не удалось отнести ошибку к известному типу — смотрите исходный текст.",
            "ours",
            False,
        ),
    )
}

_HTTP = re.compile(r"HTTP (?:Error )?(\d{3})")
_RULES: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("ssl", re.compile(r"CERTIFICATE_VERIFY_FAILED|SSLError|\[SSL", re.I)),
    (
        "timeout",
        re.compile(r"TimeoutError|timed out|GreenhouseUnavailable|временно пропущен", re.I),
    ),
    (
        "network",
        re.compile(
            r"URLError|ConnectionError|Connection (?:reset|refused|aborted)|RemoteDisconnected|"
            r"Name or service not known|nodename nor servname|Temporary failure in name|"
            r"IncompleteRead|EOF occurred",
            re.I,
        ),
    ),
    ("empty", re.compile(r"вернул 0 вакансий", re.I)),
    (
        "parser",
        re.compile(
            r"^(?:ValueError|KeyError|JSONDecodeError|TypeError|IndexError|AttributeError)\b|"
            r"не распознан|формат сайта",
            re.I,
        ),
    ),
)


def classify(error: str | None) -> str | None:
    """Тип ошибки по её тексту; ``None`` — ошибки нет."""
    if not error:
        return None
    head = error.split("; ошибки проверки:", 1)[0]
    if http := _HTTP.search(head):
        code = int(http.group(1))
        if code == 429:
            return "rate_limited"
        if code in (401, 403):
            return "forbidden"
        if code in (404, 410):
            return "not_found"
        if code >= 500:
            return "server_error"
        return "bad_request"
    for kind, pattern in _RULES:
        if pattern.search(head):
            return kind
    return "other"


def describe(kind: str) -> ErrorKind:
    return KINDS.get(kind, KINDS["other"])
