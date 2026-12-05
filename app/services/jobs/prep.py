"""Подготовка к собеседованию по вакансии — перенос «Собеседование и вопросы для практики» VacPar.

Опубликованный работодателем процесс берётся из ``data/interview_sources.json`` (только
официальные страницы компаний). Тренировочный план — по направлению вакансии и темам из
её стека. Плюс связь с InterviewBox: вопросы этой компании и поиск вопросов по темам.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote, quote_plus

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.jobs import JobPosting
from app.db.models.question import Company, Question, QuestionCompany

DATA = Path(__file__).parent / "data"

CAREER_PATHS: dict[str, dict[str, str]] = {
    "backend": {
        "title": "Python Backend и API",
        "evidence": "Пример API или интеграции. Объясни свой вклад, схему данных, тесты и поведение при сбое.",
        "exercise": "Спроектируй сервис приёма вебхуков. Как обработать повторные события, медленного поставщика и ручной повтор?",
        "rubric": "Контракт API, идемпотентность, транзакции, ограниченные повторы и наблюдаемость.",
        "coding": "Реализуй приём события с ключом идемпотентности и добавь тест на повторный запрос.",
    },
    "platform": {
        "title": "Platform и DevTools",
        "evidence": "Пример сервиса для разработчиков. Покажи, что автоматизировал и как измерил пользу для команды.",
        "exercise": "Спроектируй self-service развёртывание для нескольких команд. Как ограничить права и выполнить откат после сбоя?",
        "rubric": "Интерфейс для разработчиков, разграничение прав, поэтапный rollout, откат, метрики и работа с инцидентами.",
        "coding": "Напиши Python CLI, который валидирует конфигурацию, поддерживает dry-run и корректно сообщает о частичном сбое.",
    },
    "data": {
        "title": "Data Engineering",
        "evidence": "Пример пайплайна. Опиши источники, проверку качества, обработку дублей и повторный запуск.",
        "exercise": "Спроектируй пайплайн событий с опоздавшими сообщениями и ежедневным пересчётом. Как обеспечить воспроизводимость?",
        "rubric": "SQL, ключи дедупликации, схема данных, идемпотентный пересчёт, контроль свежести и качества.",
        "coding": "Напиши SQL для выбора последней версии события по ID и объясни, как безопасно пересчитать один день.",
    },
    "applied-ai": {
        "title": "Applied AI",
        "evidence": "Пример LLM или ML-функции как сервиса. Объясни, как измерял качество, задержку и стоимость.",
        "exercise": "Спроектируй сервис ответов по документам. Как поймать ухудшение качества при смене индекса или модели?",
        "rubric": "Данные для проверки, метрики retrieval и ответа, версии модели и индекса, таймауты и обратимый rollout.",
        "coding": "Набросай Python-тест, который прогоняет эталонные запросы и сигнализирует о регрессии качества или времени ответа.",
    },
}

# (шаблон, тема, вопрос, что показать, запрос для поиска вопросов InterviewBox)
TOPICS: tuple[tuple[re.Pattern[str], str, str, str, str], ...] = tuple(
    (re.compile(p, re.I), topic, question, check, search)
    for p, topic, question, check, search in (
        (
            r"fastapi",
            "FastAPI",
            "Где здесь нужен async? Что будет с конкурентностью, если вызвать синхронный клиент внутри async-обработчика?",
            "Лимиты конкурентности, таймауты и наблюдаемость.",
            "asyncio",
        ),
        (
            r"django|\bdrf\b",
            "Django",
            "В Django API появился N+1. Как найдёшь источник и проверишь исправление?",
            "План запросов, select_related / prefetch_related и проверка числа запросов.",
            "Django",
        ),
        (
            r"postgres|\bsql\b",
            "SQL",
            "Запрос к самой большой таблице замедлился. Что проверишь прежде, чем добавить индекс?",
            "План выполнения, селективность, нагрузка на запись и измерения.",
            "индекс",
        ),
        (
            r"kafka|rabbitmq|celery",
            "Очереди",
            "Сообщение обработали дважды после сбоя. Как исключить побочный эффект при повторной доставке?",
            "Дедупликация, фиксация результата, политика повторов.",
            "Kafka",
        ),
        (
            r"kubernetes|\bk8s\b",
            "Kubernetes",
            "После выкладки выросли ошибки 5xx. Как локализуешь проблему и решишь, когда откатывать?",
            "Readiness, метрики по версии, безопасный откат и проверка восстановления.",
            "Kubernetes",
        ),
        (
            r"airflow|\bdbt\b|\betl\b",
            "Пайплайны",
            "Нужно повторно обработать неделю после изменения схемы. Как пересчитаешь данные без двойного учёта?",
            "Партиции, версия схемы, тесты качества, правила backfill.",
            "ETL",
        ),
        (
            r"\brag\b|retrieval|\bllm\b",
            "LLM / RAG",
            "Откуда понять, что ухудшился поиск документов, а не генерация ответа?",
            "Отдельный набор оценки для retrieval, проверка фактов, задержка и сравнение с базовой версией.",
            "RAG",
        ),
        (
            r"\bmlops\b|mlflow|inference",
            "MLOps",
            "Новая версия модели перегрузила inference. Какие сигналы посмотришь и как спланируешь безопасный rollout?",
            "Нагрузка, задержка, качество по срезам, версии и fallback.",
            "MLOps",
        ),
    )
)

_SENIOR = re.compile(r"\b(?:senior|staff|lead|principal|manager)\b|старш|ведущ|техлид", re.I)


def _key(value: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (value or "").lower())


# Юридическая форма в конце названия: «Stripe, Inc.» и «Stripe» — одна компания
_LEGAL = r"[,.]?\s+(inc|llc|ltd|limited|gmbh|corp|corporation|plc|bv|ag|sa)\.?$"


def _company_key(value: str) -> str:
    return _key(re.sub(_LEGAL, "", (value or "").lower().strip()))


@lru_cache(maxsize=1)
def interview_sources() -> dict[str, dict]:
    raw = json.loads((DATA / "interview_sources.json").read_text(encoding="utf-8"))
    return {_key(k): v for k, v in raw.items() if isinstance(v, dict)}


@lru_cache(maxsize=1)
def levels_companies() -> dict[str, str]:
    raw = json.loads((DATA / "levels_companies.json").read_text(encoding="utf-8"))
    return {_key(name): name for name in raw["companies"]}


@dataclass
class Step:
    title: str
    question: str
    check: str


@dataclass
class Topic:
    topic: str
    question: str
    check: str
    search: str


@dataclass
class Published:
    scope: str
    stages: list[str]
    url: str | None


@dataclass
class Links:
    levels_url: str
    levels_embed: bool
    h1b_url: str


@dataclass
class IBCompany:
    id: str
    name: str
    questions: int


@dataclass
class Plan:
    track: str
    evidence: str
    published: Published | None
    steps: list[Step]
    topics: list[Topic]
    links: Links


def _published(job: JobPosting, slug: str | None) -> Published | None:
    sources = interview_sources()
    source = sources.get(_key(job.company)) or (sources.get(_key(slug)) if slug else None)
    if not source or not isinstance(source.get("stages"), list):
        return None
    url = source.get("url")
    return Published(
        scope=str(source.get("scope") or "Общий процесс компании"),
        stages=[str(s) for s in source["stages"]],
        url=url if isinstance(url, str) and re.match(r"^https?://", url) else None,
    )


def links(company: str) -> Links:
    canonical = levels_companies().get(_key(company))
    if canonical:
        levels = (
            "https://www.levels.fyi/charts_embed.html?company="
            f"{quote(canonical)}&track=Software%20Engineer&hide_selector=false"
        )
    else:
        levels = "https://www.google.com/search?q=" + quote_plus(
            f"site:levels.fyi {company} software engineer compensation"
        )
    h1b = "https://www.google.com/search?q=" + quote_plus(
        f"site:h1bgrader.com/h1b-sponsors/ {company}"
    )
    return Links(levels_url=levels, levels_embed=bool(canonical), h1b_url=h1b)


def plan(job: JobPosting, slug: str | None, proof: str | None, requirements: list[str]) -> Plan:
    track = CAREER_PATHS.get(job.role_group or "") or CAREER_PATHS["backend"]
    text = " ".join([job.title, *(job.matched or []), *(job.skills or []), *requirements])
    topics = [Topic(t, q, c, s) for p, t, q, c, s in TOPICS if p.search(text)][:3]
    screening_check = "Подготовь один результат из опыта. Сверь с рекрутером допустимые страны и формат оформления."
    if proof:
        screening_check += f" Опора в резюме: «{proof[:245]}»."
    steps = [
        Step(
            "Скрининг",
            "За 90 секунд объясни, какую задачу ты решал, за какой участок отвечал и почему эта роль подходит.",
            screening_check,
        ),
        Step(
            "Техническое интервью",
            track["coding"],
            "Озвучь допущения, приведи крайние случаи и объясни, как проверишь результат.",
        ),
        Step(
            "System design" if _SENIOR.search(job.title or "") else "Разбор архитектуры",
            track["exercise"],
            track["rubric"],
        ),
        Step(
            "Интервью с командой",
            "Расскажи об инциденте или техническом решении, где пришлось выбирать между скоростью и надёжностью.",
            "Опиши контекст, свои действия, результат и что бы ты изменил сейчас.",
        ),
    ]
    return Plan(
        track=track["title"],
        evidence=track["evidence"],
        published=_published(job, slug),
        steps=steps,
        topics=topics,
        links=links(job.company),
    )


async def ib_company(session: AsyncSession, company: str) -> IBCompany | None:
    """Компания с тем же названием в InterviewBox и число опубликованных вопросов оттуда."""
    key = _company_key(company)
    if not key:
        return None
    name = func.regexp_replace(func.lower(func.trim(Company.name)), _LEGAL, "")
    row = (
        await session.execute(
            select(Company.id, Company.name)
            .where(
                Company.is_active.is_(True),
                func.regexp_replace(name, "[^a-z0-9]", "", "g") == key,
            )
            .limit(1)
        )
    ).first()
    if row is None:
        return None
    count = await session.scalar(
        select(func.count())
        .select_from(QuestionCompany)
        .join(Question, Question.id == QuestionCompany.question_id)
        .where(QuestionCompany.company_id == row.id, Question.is_published.is_(True))
    )
    return IBCompany(id=str(row.id), name=row.name, questions=int(count or 0))
