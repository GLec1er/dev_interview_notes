"""Совпадение резюме с вакансией — перенос ``RESUME_SKILLS`` из браузерной части VacPar.

Процент = доля навыков из словаря, найденных в вакансии, которые есть и в резюме.
Навыки вакансии считаются при сборе (``job_postings.skills``), резюме — при сохранении.
"""

import re
from dataclasses import dataclass

RESUME_SKILLS: tuple[tuple[str, re.Pattern[str]], ...] = tuple(
    (label, re.compile(pattern, re.I))
    for label, pattern in (
        ("Python", r"\bpython\b"),
        ("FastAPI", r"fastapi"),
        ("Django", r"django"),
        ("asyncio", r"asyncio|\basync\b"),
        ("SQLAlchemy", r"sqlalchemy"),
        ("Pydantic", r"pydantic"),
        ("Celery", r"celery"),
        ("gRPC", r"grpc"),
        ("WebSocket", r"websocket"),
        ("LLM", r"\bllms?\b|large language model"),
        ("LangGraph/LangChain", r"langgraph|langchain"),
        ("AI agents", r"\bagents?\b|agentic"),
        ("RAG", r"\brag\b|retrieval"),
        ("Speech/Audio", r"whisper|speech|audio"),
        ("PostgreSQL", r"postgres"),
        ("Redis", r"redis"),
        ("Kafka", r"kafka"),
        ("NATS", r"\bnats\b"),
        ("Airflow", r"airflow"),
        ("Spark", r"spark"),
        ("Docker", r"docker"),
        ("Kubernetes", r"kubernetes|\bk8s\b"),
        ("CI/CD", r"ci/cd|gitlab|jenkins"),
        ("Prometheus", r"prometheus"),
        ("Microservices", r"microservice"),
        ("Distributed systems", r"distributed systems"),
        ("REST API", r"rest(ful)? api"),
    )
)


def find_skills(text: str) -> list[str]:
    """Навыки словаря, упомянутые в тексте, в порядке словаря."""
    return [label for label, pattern in RESUME_SKILLS if pattern.search(text or "")]


@dataclass(frozen=True)
class Match:
    percent: int | None
    matched: list[str]
    missing: list[str]


def match(job_skills: list[str], resume_skills: list[str]) -> Match:
    """Без навыков в вакансии сравнивать нечего: процент — None (в интерфейсе прочерк)."""
    have = set(resume_skills)
    matched = [s for s in job_skills if s in have]
    missing = [s for s in job_skills if s not in have]
    percent = round(100 * len(matched) / len(job_skills)) if job_skills else None
    return Match(percent=percent, matched=matched, missing=missing)
