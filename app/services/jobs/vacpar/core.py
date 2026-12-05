#!/usr/bin/env python3
"""
Сбор вакансий VacPar, перенесённый в InterviewBox.

Собирает открытые вакансии напрямую из публичных API ATS-систем и карьерных
сайтов, фильтрует по названию и региону и оценивает соответствие профилю
Senior Python Backend / AI-LLM. Только стандартная библиотека.

Отличия от локального VacPar: нет CLI, HTML/CSV-отчётов и файлов состояния
(их заменяют таблицы job_postings/job_sources), Revolut без локального снимка.
Сохранение в базу — app/services/jobs/collect.py.
"""

from __future__ import annotations

import html
import json
import re
import ssl
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from collections import deque
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from dataclasses import dataclass, field
from datetime import datetime
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

from .itrelocate import canonical_job_url
from .itrelocate import fetch as fetch_itrelocate
from .job_details import (
    compensation_from_ashby,
    compensation_from_greenhouse,
    compensation_from_lever,
    compensation_from_text,
    enrich_job,
    merge_compensation,
)
from .regional_employers import SOURCES as EMPLOYER_FEEDS
from .regional_employers import fetch_employer
from .regional_sources import fetch_regional
from .us_career_sites import fetch as fetch_us_careers
from .us_career_sites import fetch_greenhouse_board

HERE = Path(__file__).resolve().parent
UA = "Mozilla/5.0 (job-parser)"

# --------------------------------------------------------------------------
# Профиль кандидата (из резюме). Меняйте веса под себя.
# --------------------------------------------------------------------------

# Вакансия проходит, только если в названии есть одно из этих слов.
TITLE_INCLUDE = [
    r"back[\s-]?end",
    r"python",
    r"software engineer",
    r"software developer",
    r"platform engineer",
    r"ai engineer",
    r"ml engineer",
    r"machine learning engineer",
    r"llm",
    r"applied ai",
    r"genai",
    r"generative ai",
    r"agent",
    r"full[\s-]?stack",
    r"engineering manager",
    r"tech(nical)? lead",
    r"staff engineer",
    r"member of technical staff",
    r"data engineer",
    r"infrastructure engineer",
    r"\bapi\b",
    r"fastapi",
    r"django",
    r"\bflask\b",
    r"integrations? (?:engineer|developer)",
    r"developer (?:productivity|experience)",
    r"backend platform",
    r"инженер\w* интеграци",
    r"разработчик\w* интеграци",
    r"дата[ -]инженер",
    r"mlops",
    r"developer tools?",
    r"devex",
    r"automation engineer",
    r"б[эе]к[ -]?[еэ]нд",
    r"\b(?:ml|ai|llm)[\s‑–-]*(?:разработчик|инженер)",
    r"инженер\w* (?:машинного обучения|по машинному обучению|данных)",
    r"(?:разработчик|инженер)\w*.*(?:\bml\b|\bai\b|\bllm\b|больших языковых моделей)",
]
# Отсекаем явно неподходящие роли.
TITLE_EXCLUDE = [
    r"фронт[ -]?энд|стаж[её]р|младший|\bтестировщик",
    r"front[\s-]?end",
    r"\bios\b",
    r"android",
    r"mobile",
    r"\bintern(?:ship|s)?\b",
    r"junior",
    r"\bjr\b",
    r"graduate",
    r"working student",
    r"werkstudent",
    r"sales",
    r"recruit",
    r"marketing",
    r"designer",
    r"account",
    r"legal",
    r"counsel",
    r"\b(?:qa|aqa|sdet)\b",
    r"test engineer|test automation|automation testing",
    r"hardware",
    r"embedded",
    r"firmware",
    r"\bc\+\+",
    r"salesforce",
    r"support engineer",
    r"solutions engineer",
    r"sre\b",
    r"security engineer",
    r"specialist",
    r"analyst",
    r"scientist",
    r"researcher",
    r"product manager",
    r"program manager",
    r"project manager",
    r"customer",
    r"success",
    r"go[\s-]to[\s-]market",
    r"deployment strategist",
    r"forward deployed",
    r"evangelist",
    r"advocate",
    r"writer",
    r"recruiter",
    r"operations",
    r"\bops\b(?!.*engineer)",
    r"partnerships?\b(?!.*engineer)",
]
# Бонусы за название.
TITLE_BONUS = {
    r"python": 15,
    r"back[\s-]?end|б[эе]к[ -]?[еэ]нд": 12,
    r"llm|genai|generative ai|applied ai|ai engineer|agent|\bml[\s‑–-]*(?:разработчик|инженер)": 15,
    r"\b(?:fastapi|django|flask)\b": 14,
    r"\bintegrations? (?:engineer|developer)\b|инженер\w* интеграци": 8,
    r"senior|sr\.?\b": 8,
    r"staff|lead|principal": 6,
    r"platform": 4,
}
# Навыки из резюме: (название, regex, вес). Ищутся в названии и описании вакансии.
SKILLS = [
    ("Python", r"\bpython\b", 12),
    ("FastAPI", r"fastapi", 10),
    ("Django", r"django", 8),
    ("Flask", r"\bflask\b", 8),
    (
        "API integrations",
        r"api integration|integrat(?:e|ion|ions|ing) (?:with|into|to) (?:external |third.party )?apis?",
        6,
    ),
    ("asyncio", r"asyncio|\basync\b", 4),
    ("SQLAlchemy", r"sqlalchemy", 5),
    ("Pydantic", r"pydantic", 4),
    ("Celery", r"celery", 4),
    ("gRPC", r"grpc", 3),
    ("WebSocket", r"websocket", 2),
    ("LLM", r"\bllms?\b|large language model", 10),
    ("LangGraph/LangChain", r"langgraph|langchain", 8),
    ("AI-агенты", r"\bagents?\b|agentic|ии[ -]агент", 6),
    ("RAG", r"\brag\b|retrieval", 4),
    ("Speech/Audio", r"whisper|speech|audio", 3),
    ("PostgreSQL", r"postgres", 6),
    ("Redis", r"redis", 4),
    ("Kafka", r"kafka", 4),
    ("NATS", r"\bnats\b", 3),
    ("Airflow", r"airflow", 4),
    ("Spark", r"spark", 3),
    ("Docker", r"docker", 3),
    ("Kubernetes", r"kubernetes|\bk8s\b", 5),
    ("CI/CD", r"ci/cd|gitlab|jenkins", 2),
    ("Prometheus", r"prometheus", 2),
    ("Микросервисы", r"microservice", 3),
    ("Distributed systems", r"distributed systems", 3),
    ("REST API", r"rest(ful)? api", 3),
]
# Штраф, если вакансия требует то, чего нет в резюме: (название, regex, вес).
PENALTY = [
    ("Нужен security clearance", r"security clearance|ts/sci", -40),
    (
        "Нужно гражданство США",
        r"must be a (us|u\.s\.) citizen|u\.s\. citizenship (is )?required",
        -30,
    ),
    ("Основной язык Go", r"\bgo(lang)? (is|as) (the|our) (primary|main)", -10),
    ("Нужен немецкий/французский", r"fluent (german|french|dutch)|german (c1|c2)|deutsch", -15),
]

# --------------------------------------------------------------------------
# Регионы
# --------------------------------------------------------------------------

US_PAT = re.compile(
    r"\b(united states|usa|u\.s\.|us-|\bus\b|new york|nyc|san francisco|sf\b|seattle|austin|boston|"
    r"chicago|los angeles|denver|atlanta|miami|washington|palo alto|mountain view|"
    r"sunnyvale|san jose|san mateo|menlo park|bellevue|portland|dallas|"
    r"[A-Z][a-z]+, (CA|NY|WA|TX|MA|IL|CO|GA|FL|OR|NJ|VA|NC|PA|UT|AZ|MN|DC))\b",
    re.I,
)
EU_WORDS = (
    "europe|emea|eu\\b|united kingdom|uk\\b|england|london|ireland|dublin|germany|berlin|munich|"
    "münchen|hamburg|frankfurt|cologne|köln|netherlands|amsterdam|rotterdam|france|paris|spain|"
    "madrid|barcelona|portugal|lisbon|porto|italy|milan|rome|poland|warsaw|krakow|wroclaw|"
    "czech|prague|austria|vienna|switzerland|zurich|zürich|geneva|sweden|stockholm|denmark|"
    "copenhagen|norway|oslo|finland|helsinki|belgium|brussels|estonia|tallinn|latvia|riga|"
    "lithuania|vilnius|romania|bucharest|hungary|budapest|greece|athens|serbia|belgrade|"
    "cyprus|limassol|bulgaria|sofia|croatia|zagreb|luxembourg|malta|edinburgh|manchester|"
    "cambridge|oxford|bristol"
)
EU_PAT = re.compile(rf"\b({EU_WORDS})", re.I)
US_AMBIGUOUS_CITY = re.compile(
    r"\b(?:US-(?:MA-Cambridge|CA-Dublin)\b|"
    r"(?:cambridge|dublin)[\s,(-]+(?:united states|usa|us)\b|"
    r"cambridge[\s,(-]+(?:massachusetts|ma)\b|dublin[\s,(-]+(?:california|ca)\b)",
    re.I,
)
CA_PAT = re.compile(
    r"\b(?:canada|ontario|qu[eé]bec|british columbia|alberta|manitoba|saskatchewan|"
    r"nova scotia|new brunswick|newfoundland|prince edward island|northwest territories|"
    r"nunavut|yukon|toronto|montr[eé]al|ottawa|calgary|edmonton|winnipeg|saskatoon|"
    r"vancouver(?!\s*,?\s+(?:wa\b|washington\b)))\b",
    re.I,
)
LOCAL_COUNTRIES = {
    "ru": re.compile(
        r"\b(?:russia|russian federation|moscow|st[. ]+petersburg|saint petersburg|"
        r"novosibirsk|yekaterinburg|ekaterinburg|kazan|nizhny novgorod|rostov-on-don|"
        r"росси[яию]|рф|москв[аеуы]|санкт[ -]петербург|новосибирск|екатеринбург|казань|нижний новгород|"
        r"краснодар|самара|воронеж|пермь|уфа|челябинск|ростов-на-дону|тюмень)\b",
        re.I,
    ),
    "ge": re.compile(r"\b(?:tbilisi|batumi|kutaisi|грузи[яию]|тбилиси|батуми|кутаиси)\b", re.I),
    "kz": re.compile(
        r"\b(?:kazakhstan|almaty|astana|nur[ -]sultan|shymkent|karaganda|atyrau|"
        r"казахстан|алматы|алма[ -]ата|астана|нур[ -]султан|шымкент|караганда|атырау)\b",
        re.I,
    ),
    "am": re.compile(r"\b(?:armenia|yerevan|gyumri|армен[ияеи]+|ереван|гюмри)\b", re.I),
    "ae": re.compile(
        r"\b(?:united arab emirates|uae|dubai|abu dhabi|sharjah|оаэ|дубай|абу[- ]даби)\b", re.I
    ),
    "cy": re.compile(
        r"\b(?:cyprus|limassol|nicosia|larnaca|paphos|кипр[аеу]?|лимас[с]?ол|никосия|ларнака|пафос)\b",
        re.I,
    ),
    "vn": re.compile(
        r"\b(?:viet\s?nam|việt nam|hanoi|hà nội|ho chi minh|hồ chí minh|saigon|"
        r"da nang|đà nẵng|danang|вьетнам[аеу]?|ханой|хошимин|дананг)\b",
        re.I,
    ),
}
CIS_COUNTRIES = {"ru", "ge", "kz"}
REMOTE_PAT = re.compile(
    r"remote|anywhere|distributed|work from home|wfh|\bworldwide\b|"
    r"\bудал[её]н\w*|\bдистанцион\w*",
    re.I,
)


def classify_region(location: str, remote_flag: bool = False) -> set[str]:
    regions: set[str] = set()
    # Exclude only the Cambridge/Dublin occurrences explicitly qualified as
    # U.S. locations. A separate Dublin can still mean Ireland.
    if US_PAT.search(location) or US_AMBIGUOUS_CITY.search(location):
        regions.add("us")
    if EU_PAT.search(US_AMBIGUOUS_CITY.sub("", location)):
        regions.add("eu")
    if CA_PAT.search(location):
        regions.add("ca")
    for country, pattern in LOCAL_COUNTRIES.items():
        if pattern.search(location):
            regions.add(country)
    # Avoid assigning the U.S. state to the country. A named Georgian city
    # still establishes the country in a multi-location job.
    for part in re.split(r"[;|]", location):
        if not re.search(r"\bgeorgia\b", part, re.I):
            continue
        us_city = re.search(
            r"\b(?:savannah|augusta|athens|macon|columbus|marietta|alpharetta),?\s+georgia\b",
            part,
            re.I,
        )
        if US_PAT.search(part) or us_city:
            regions.add("us")
        else:
            regions.add("ge")
    if regions & CIS_COUNTRIES:
        regions.add("cis")
    if "cy" in regions:
        regions.add("eu")
    if remote_flag or REMOTE_PAT.search(location):
        regions.add("remote")
    return regions


# --------------------------------------------------------------------------
# Модель
# --------------------------------------------------------------------------


@dataclass
class Job:
    company: str
    title: str
    location: str
    url: str
    source: str
    description: str = ""
    posted: str = ""
    remote: bool = False
    regions: list[str] = field(default_factory=list)
    score: int = 0
    matched: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    first_seen: str = ""
    is_new: bool = False
    compensation: list[dict] = field(default_factory=list)
    mobility: dict = field(default_factory=dict)
    workplace: str = ""
    apply_url: str = ""
    role_group: str = ""
    role_evidence: list[str] = field(default_factory=list)
    listing_url: str = ""
    relocation_tag: bool = False
    details_unavailable: bool = False


def normalize_workplace(value: str | None) -> str:
    if not isinstance(value, str):
        return ""
    normalized = re.sub(r"[\s_-]+", "", value.lower()).removesuffix("work")
    return {
        "remote": "remote",
        "hybrid": "hybrid",
        "onsite": "onsite",
        "inoffice": "onsite",
        "office": "onsite",
    }.get(normalized, "")


def strip_html(text: str) -> str:
    text = html.unescape(text or "")
    text = re.sub(r"<[^>]+>", " ", text)
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def make_ssl_context() -> ssl.SSLContext:
    """Контекст с корневыми сертификатами.

    Python с python.org на macOS не видит системные сертификаты
    (ошибка CERTIFICATE_VERIFY_FAILED). Пробуем по очереди:
    стандартные пути -> пакет certifi -> системное хранилище macOS.
    """
    ctx = ssl.create_default_context()
    if ctx.get_ca_certs():
        return ctx
    try:
        import certifi  # type: ignore

        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        pass
    if sys.platform == "darwin":
        pems = []
        for kc in (
            "/System/Library/Keychains/SystemRootCertificates.keychain",
            "/Library/Keychains/System.keychain",
        ):
            try:
                pems.append(
                    subprocess.run(
                        ["security", "find-certificate", "-a", "-p", kc],
                        capture_output=True,
                        text=True,
                        timeout=30,
                        check=True,
                    ).stdout
                )
            except (OSError, subprocess.SubprocessError):
                pass
        if any(pems):
            bundle = Path(tempfile.gettempdir()) / "jobhunter_ca.pem"
            bundle.write_text("".join(pems), encoding="utf-8")
            return ssl.create_default_context(cafile=str(bundle))
    return ctx


SSL_CTX = make_ssl_context()
GREENHOUSE_REQUESTS = threading.BoundedSemaphore(2)
GREENHOUSE_TIMEOUT_LIMIT = 4
GREENHOUSE_PAUSE_SECONDS = 120


class GreenhouseUnavailable(RuntimeError):
    """The host stopped responding across several consecutive requests."""


class GreenhouseBackoff:
    def __init__(self):
        self.lock = threading.Lock()
        self.timeouts = 0
        self.paused_until = 0.0

    def check(self):
        with self.lock:
            if time.monotonic() < self.paused_until:
                raise GreenhouseUnavailable(
                    "Greenhouse временно пропущен после серии сетевых таймаутов"
                )
            if self.paused_until:
                self.timeouts = 0
                self.paused_until = 0.0

    def answered(self):
        with self.lock:
            if not self.paused_until:
                self.timeouts = 0

    def timed_out(self):
        with self.lock:
            if not self.paused_until:
                self.timeouts += 1
                if self.timeouts >= GREENHOUSE_TIMEOUT_LIMIT:
                    self.paused_until = time.monotonic() + GREENHOUSE_PAUSE_SECONDS
        self.check()


GREENHOUSE_BACKOFF = GreenhouseBackoff()

WORKDAY_PAUSE_SECONDS = 300


class WorkdayUnavailable(RuntimeError):
    """Cloudflare перед *.myworkdayjobs.com попросил сбавить частоту запросов."""


class WorkdayBackoff:
    """После первого 429 от Workday остальные его борды в этом сборе не дёргаем.

    Cloudflare блокирует IP целиком (все тенанты Workday), и каждый следующий запрос
    только продлевает блок; сбор по расписанию повторит их через 12 часов.
    """

    def __init__(self):
        self.lock = threading.Lock()
        self.paused_until = 0.0

    def paused(self) -> bool:
        with self.lock:
            return time.monotonic() < self.paused_until

    def check(self):
        if self.paused():
            raise WorkdayUnavailable(
                "HTTP 429: Workday (Cloudflare) ограничил частоту запросов; "
                "борд пропущен до следующего сбора"
            )

    def limited(self):
        with self.lock:
            self.paused_until = time.monotonic() + WORKDAY_PAUSE_SECONDS


WORKDAY_BACKOFF = WorkdayBackoff()


def _cloudflare_challenge(exc: urllib.error.HTTPError) -> bool:
    if exc.code == 429:
        return True
    if exc.code != 403:
        return False
    try:
        body = exc.read(4096).decode("utf-8", "replace")
    except Exception:  # noqa: BLE001 — тело ошибки может быть уже прочитано
        return False
    return "_cf_chl" in body or "challenge-platform" in body


def read_workday(request, timeout):
    """POST к API Workday с учётом паузы после 429/проверки Cloudflare."""
    WORKDAY_BACKOFF.check()
    try:
        with urllib.request.urlopen(request, timeout=timeout, context=SSL_CTX) as response:
            return json.load(response)
    except urllib.error.HTTPError as exc:
        if _cloudflare_challenge(exc):
            WORKDAY_BACKOFF.limited()
            raise WorkdayUnavailable(
                f"HTTP 429: Workday (Cloudflare) ограничил частоту запросов (ответ {exc.code}); "
                "остальные борды Workday пропущены до следующего сбора"
            ) from exc
        raise


def read_response(request, timeout):
    with urllib.request.urlopen(request, timeout=timeout, context=SSL_CTX) as response:
        return response.read().decode("utf-8")


def read_greenhouse(request, timeout):
    GREENHOUSE_BACKOFF.check()
    with GREENHOUSE_REQUESTS:
        GREENHOUSE_BACKOFF.check()
        try:
            result = read_response(request, min(timeout, 12))
        except urllib.error.HTTPError:
            GREENHOUSE_BACKOFF.answered()
            raise
        except (TimeoutError, urllib.error.URLError) as exc:
            if isinstance(exc, TimeoutError) or isinstance(
                getattr(exc, "reason", None), TimeoutError
            ):
                GREENHOUSE_BACKOFF.timed_out()
            raise
        GREENHOUSE_BACKOFF.answered()
        return result


def get_text(url: str, timeout: int = 45, retries: int = 3) -> str:
    """GET с повторами; Retry-After задаёт минимальную паузу после 429/5xx."""
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    greenhouse = urlsplit(url).hostname == "boards-api.greenhouse.io"
    read = read_greenhouse if greenhouse else read_response
    for attempt in range(retries):
        delay = 2 * (2**attempt)
        try:
            return read(req, timeout)
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504) or attempt == retries - 1:
                raise
            if e.code == 429:
                delay = 10 * (2**attempt)
            retry_after = e.headers.get("Retry-After") if e.headers else None
            if retry_after:
                try:
                    seconds = float(retry_after)
                except ValueError:
                    try:
                        seconds = parsedate_to_datetime(retry_after).timestamp() - time.time()
                    except (ValueError, TypeError, OverflowError):
                        seconds = 0
                delay = max(delay, seconds)
            if greenhouse and delay > 15:
                # The server requested a longer wait. Leave this board for a later refresh.
                raise
        except (TimeoutError, urllib.error.URLError, ConnectionError) as e:
            if "CERTIFICATE_VERIFY_FAILED" in str(e) or attempt == retries - 1:
                raise
        time.sleep(delay)


def get_json(url: str, timeout: int = 45, retries: int = 3):
    return json.loads(get_text(url, timeout=timeout, retries=retries))


# --------------------------------------------------------------------------
# Источники (ATS)
# --------------------------------------------------------------------------


def fetch_greenhouse(slug: str) -> list[Job]:
    # Список без описаний (быстро), затем описания только для подходящих названий:
    # ?content=true у больших компаний весит мегабайты и отваливается по таймауту.
    base = f"https://boards-api.greenhouse.io/v1/boards/{slug}/jobs"
    data = get_json(base, timeout=12, retries=2)
    jobs = parse_greenhouse(slug, data)
    ids = {j.get("absolute_url", ""): j.get("id") for j in data.get("jobs", [])}
    todo = [j for j in jobs if title_ok(j.title) and ids.get(j.url)]

    def load(job: Job) -> None:
        try:
            d = get_json(f"{base}/{ids[job.url]}?pay_transparency=true", timeout=10, retries=1)
            if not isinstance(d, dict) or not isinstance(d.get("content"), str):
                raise ValueError("Greenhouse: описание вакансии не распознано")
            job.description = strip_html(d["content"])
            job.compensation = merge_compensation(
                job.compensation, compensation_from_greenhouse(d, job.url, job.location)
            )
        except GreenhouseUnavailable:
            raise
        except (OSError, ValueError, TypeError, KeyError):
            job.details_unavailable = True

    with ThreadPoolExecutor(max_workers=4) as ex:
        list(ex.map(load, todo))
    return jobs


def parse_greenhouse(slug: str, data: dict) -> list[Job]:
    jobs = []
    for j in data.get("jobs", []):
        loc = (j.get("location") or {}).get("name", "")
        offices = ", ".join(o.get("name", "") for o in j.get("offices", []) if o.get("name"))
        location = loc if not offices or offices in loc else f"{loc} | {offices}"
        url = j.get("absolute_url", "")
        jobs.append(
            Job(
                company=slug,
                title=j.get("title", ""),
                location=location,
                url=url,
                source="greenhouse",
                description=strip_html(j.get("content", "")),
                posted=(j.get("updated_at") or "")[:10],
                compensation=compensation_from_greenhouse(j, url, location),
            )
        )
    return jobs


def fetch_lever(slug: str) -> list[Job]:
    try:
        data = get_json(f"https://api.lever.co/v0/postings/{slug}?mode=json")
    except urllib.error.HTTPError as e:
        if e.code != 404:
            raise
        data = get_json(f"https://api.eu.lever.co/v0/postings/{slug}?mode=json")
    return parse_lever(slug, data)


def parse_lever(slug: str, data: list) -> list[Job]:
    jobs = []
    for j in data:
        cat = j.get("categories") or {}
        locs = cat.get("allLocations") or [cat.get("location", "")]
        lists = " ".join(
            f"{x.get('text', '')} {strip_html(x.get('content', ''))}" for x in j.get("lists", [])
        )
        created = j.get("createdAt")
        url = j.get("hostedUrl", "")
        jobs.append(
            Job(
                company=slug,
                title=j.get("text", ""),
                location=", ".join(filter(None, locs)),
                url=url,
                source="lever",
                description=f"{j.get('descriptionPlain', '')} {lists} {j.get('additionalPlain', '')} {j.get('salaryDescriptionPlain', '')}",
                posted=datetime.fromtimestamp(created / 1000).strftime("%Y-%m-%d")
                if created
                else "",
                remote=(j.get("workplaceType") == "remote"),
                compensation=compensation_from_lever(j, url, ", ".join(filter(None, locs))),
                workplace=normalize_workplace(j.get("workplaceType")),
                apply_url=j.get("applyUrl") or "",
            )
        )
    return jobs


def fetch_ashby(slug: str) -> list[Job]:
    data = get_json(
        f"https://api.ashbyhq.com/posting-api/job-board/{slug}?includeCompensation=true"
    )
    return parse_ashby(slug, data)


def parse_ashby(slug: str, data: dict) -> list[Job]:
    jobs = []
    for j in data.get("jobs", []):
        if j.get("isListed") is False:
            continue
        locs = [j.get("location", "")] + [
            s.get("location", "") for s in j.get("secondaryLocations", []) or []
        ]
        addr = (j.get("address") or {}).get("postalAddress") or {}
        country = addr.get("addressCountry", "")
        location = ", ".join(filter(None, locs + [country]))
        url = j.get("jobUrl", "")
        jobs.append(
            Job(
                company=slug,
                title=j.get("title", ""),
                location=location,
                url=url,
                source="ashby",
                description=j.get("descriptionPlain") or strip_html(j.get("descriptionHtml", "")),
                posted=(j.get("publishedAt") or "")[:10],
                remote=bool(j.get("isRemote")) or j.get("workplaceType") == "Remote",
                compensation=compensation_from_ashby(j, url, location),
                workplace=normalize_workplace(j.get("workplaceType")),
                apply_url=j.get("applyUrl") or "",
            )
        )
    return jobs


def fetch_smartrecruiters(slug: str, country: str = "") -> list[Job]:
    jobs, offset = [], 0
    endpoint = f"https://api.smartrecruiters.com/v1/companies/{slug}/postings"
    country_filter = f"&country={country}" if country else ""
    while True:
        data = get_json(f"{endpoint}?limit=100&offset={offset}{country_filter}")
        jobs += parse_smartrecruiters(slug, data)
        offset += 100
        if offset >= data.get("totalFound", 0) or offset >= 2000:
            break
    if country:
        matching = [job for job in jobs if title_ok(job.title)][:24]
        missing = 0
        for job in matching:
            posting = job.url.rsplit("/", 1)[-1]
            if not posting.isdigit():
                continue
            try:
                detail = get_json(f"{endpoint}/{posting}", timeout=12, retries=1)
            except (OSError, ValueError):
                missing += 1
                continue
            sections = (detail.get("jobAd") or {}).get("sections") or {}
            job.description = (
                "\n".join(
                    strip_html((sections.get(key) or {}).get("text") or "")
                    for key in ("jobDescription", "qualifications", "additionalInformation")
                ).strip()
                or job.description
            )
        if missing:
            print(f"  ! {slug}: не загружены подробности {missing} вакансий", file=sys.stderr)
    return jobs


def parse_smartrecruiters(slug: str, data: dict) -> list[Job]:
    jobs = []
    for j in data.get("content", []):
        loc = j.get("location") or {}
        country = loc.get("country")
        if isinstance(country, str) and country.lower() == "vn":
            country = "Vietnam"
        location = ", ".join(filter(None, [loc.get("city"), loc.get("region"), country]))
        jobs.append(
            Job(
                company=slug,
                title=j.get("name", ""),
                location=location,
                url=f"https://jobs.smartrecruiters.com/{slug}/{j.get('id')}",
                source="smartrecruiters",
                description=" ".join(
                    filter(
                        None,
                        [
                            (j.get("function") or {}).get("label"),
                            (j.get("department") or {}).get("label"),
                        ],
                    )
                ),
                posted=(j.get("releasedDate") or "")[:10],
                remote=bool(loc.get("remote")),
                workplace="hybrid" if loc.get("hybrid") else "",
            )
        )
    return jobs


def fetch_workable(slug: str) -> list[Job]:
    data = get_json(f"https://apply.workable.com/api/v1/widget/accounts/{slug}?details=true")
    return parse_workable(slug, data)


def parse_workable(slug: str, data: dict) -> list[Job]:
    jobs = []
    for j in data.get("jobs", []):
        locs = j.get("locations") or [{"city": j.get("city"), "country": j.get("country")}]
        location = "; ".join(
            ", ".join(filter(None, [l.get("city"), l.get("region"), l.get("country")]))
            for l in locs
        )
        jobs.append(
            Job(
                company=slug,
                title=j.get("title", ""),
                location=location,
                url=j.get("url")
                or j.get("application_url")
                or f"https://apply.workable.com/{slug}/j/{j.get('shortcode')}/",
                source="workable",
                description=strip_html(j.get("description", "")),
                posted=(j.get("published_on") or j.get("created_at") or "")[:10],
                remote=bool(j.get("telecommuting")),
            )
        )
    return jobs


def fetch_deel(slug: str) -> list[Job]:
    if slug != "deel":
        raise ValueError("Источник deel поддерживает только идентификатор deel")
    return parse_deel(slug, get_text("https://www.deel.com/careers/"))


class _Links(HTMLParser):
    """Small stdlib link extractor used by the company career page adapters."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links: list[dict[str, str]] = []
        self.current: dict[str, str] | None = None
        self.stack: list[dict[str, str]] = []
        self.elements: list[dict[str, object]] = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "a":
            self.current = {
                "href": attrs.get("href", ""),
                "class": attrs.get("class", ""),
                "text": "",
                "title": "",
                "meta": "",
            }
            self.stack.append(self.current)
        elif self.stack:
            cls = attrs.get("class", "")
            parent = self.elements[-1] if self.elements else {}
            self.elements.append(
                {
                    "tag": tag,
                    "title": "role-title" in cls
                    or "text-copy-strong" in cls
                    or bool(parent.get("title")),
                    "meta": "role-meta" in cls or bool(parent.get("meta")),
                }
            )

    def handle_data(self, data):
        if self.stack:
            self.stack[-1]["text"] += data
            current = self.elements[-1] if self.elements else {}
            if current.get("title"):
                self.stack[-1]["title"] += data
            if current.get("meta"):
                self.stack[-1]["meta"] += data

    def handle_endtag(self, tag):
        if tag == "a" and self.stack:
            self.links.append(self.stack.pop())
            self.elements.clear()
        elif self.stack:
            for i in range(len(self.elements) - 1, -1, -1):
                if self.elements[i]["tag"] == tag:
                    del self.elements[i:]
                    break


class _MainText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.depth = 0
        self.text: list[str] = []

    def handle_starttag(self, tag, attrs):
        if tag in ("main", "article"):
            self.depth += 1

    def handle_endtag(self, tag):
        if tag in ("main", "article") and self.depth:
            self.depth -= 1

    def handle_data(self, data):
        if self.depth:
            self.text.append(data)


def _main_text(page: str) -> str:
    parser = _MainText()
    parser.feed(page)
    return " ".join(" ".join(parser.text).split())


class _Buttons(HTMLParser):
    """Extract visible open-position buttons that do not contain anchors."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.rows: list[dict[str, str]] = []
        self.current: dict[str, object] | None = None
        self.mode = ""

    def handle_starttag(self, tag, attrs):
        if tag == "button":
            self.current = {"title": "", "paragraphs": [], "description": ""}
        elif self.current and tag == "h3":
            self.mode = "title"
        elif self.current and tag == "p":
            self.mode = "description"

    def handle_data(self, data):
        if self.current and self.mode:
            if self.mode == "description":
                self.current["paragraphs"].append(data)
            else:
                self.current[self.mode] += data

    def handle_endtag(self, tag):
        if tag in ("h3", "p"):
            self.mode = ""
        elif tag == "button" and self.current:
            self.current["description"] = " ".join(self.current["paragraphs"])
            del self.current["paragraphs"]
            self.rows.append({key: value.strip() for key, value in self.current.items()})
            self.current = None


def parse_pydantic(slug: str, page: str) -> list[Job]:
    links = _Links()
    links.feed(page)
    jobs = []
    for item in links.links:
        href = item["href"]
        if not href.startswith("/jobs/"):
            continue
        title = strip_html(item["title"])
        if not title:
            raise ValueError("Pydantic: ссылка роли без названия")
        meta = item["meta"]
        remote = bool(re.search(r"\bremote\b", meta, re.I))
        location = "Fully remote" if re.search(r"fully remote", meta, re.I) else ""
        jobs.append(
            Job(
                company=slug,
                title=title,
                location=location,
                url="https://pydantic.dev" + href,
                source="pydantic",
                remote=remote,
            )
        )
    if not jobs:
        raise ValueError("Pydantic: вакансии не найдены; формат страницы мог измениться")
    return jobs


def fetch_pydantic(slug: str) -> list[Job]:
    if slug != "pydantic":
        raise ValueError("Источник pydantic поддерживает только идентификатор pydantic")
    jobs = parse_pydantic(slug, get_text("https://pydantic.dev/about"))
    todo = [job for job in jobs if title_ok(job.title)]

    def load(job: Job) -> None:
        try:
            page = get_text(job.url, timeout=25, retries=2)
            job.description = _main_text(page)
        except Exception:  # description is supplemental; preserve the listed role on failure
            pass

    with ThreadPoolExecutor(max_workers=3) as ex:
        list(ex.map(load, todo))
    return jobs


def parse_browseruse(slug: str, page: str) -> list[Job]:
    links = _Links()
    links.feed(page)
    jobs = []
    applied_titles = set()
    for item in links.links:
        href = item["href"]
        if not href.startswith("mailto:apply@browser-use.com?subject="):
            continue
        title = strip_html(item["title"])
        if not title:
            raise ValueError("Browser Use: ссылка подачи без названия роли")
        jobs.append(
            Job(
                company=slug,
                title=title,
                location="San Francisco, CA (in person)",
                url=href,
                source="browseruse",
                description=strip_html(item["text"]).replace(title, "").strip(),
            )
        )
        applied_titles.add(title)
    buttons = _Buttons()
    buttons.feed(page)
    confirmed = {
        "Forward-Deployed Engineer": (
            "Founding Forward-Deployed Engineer",
            "mailto:apply@browser-use.com?subject=Founding%20Forward-Deployed%20Engineer",
        ),
        "Infrastructure Engineer": (
            "Founding Infrastructure Engineer (Infra God)",
            "mailto:apply@browser-use.com?subject=Founding%20Infrastructure%20Engineer%20(Infra%20God)",
        ),
    }
    for row in buttons.rows:
        title = row["title"]
        if not title or title in applied_titles:
            continue
        application = confirmed.get(title)
        if application is None:
            raise ValueError(
                f"Browser Use: неизвестная роль {title!r}; проверьте URL подачи в careers UI"
            )
        jobs.append(
            Job(
                company=slug,
                title=application[0],
                location="San Francisco, CA (in person)",
                url=application[1],
                source="browseruse",
                description=row["description"],
                compensation=compensation_from_text(
                    row["description"], application[1], "San Francisco, CA"
                ),
            )
        )
        applied_titles.add(title)
    if not jobs:
        raise ValueError("Browser Use: роли не найдены; формат страницы мог измениться")
    return jobs


def fetch_browseruse(slug: str) -> list[Job]:
    if slug != "browser-use":
        raise ValueError("Источник browseruse поддерживает только идентификатор browser-use")
    return parse_browseruse(slug, get_text("https://browser-use.com/careers"))


def parse_plata(slug: str, data: dict) -> list[Job]:
    if not isinstance(data, dict) or not isinstance(data.get("jobs"), list):
        raise ValueError("Plata: jobs не найден в API-ответе; формат изменился")
    jobs = []
    for row in data["jobs"]:
        if not isinstance(row, dict) or not row.get("id") or not row.get("title"):
            raise ValueError("Plata: вакансия без id или названия")
        url = row.get("absolute_url", "")
        if not url.startswith("https://plata.careers/vacancy/details?"):
            raise ValueError("Plata: ссылка вакансии имеет неожиданный формат")
        loc = row.get("location") or {}
        if not isinstance(loc, dict):
            raise ValueError("Plata: location имеет неожиданный формат")
        metadata = row.get("metadata") or []
        if not isinstance(metadata, list):
            raise ValueError("Plata: metadata имеет неожиданный формат")
        work_model = next(
            (
                str(x.get("value", ""))
                for x in metadata
                if isinstance(x, dict) and x.get("name") == "work_model"
            ),
            "",
        )
        jobs.append(
            Job(
                company=slug,
                title=row["title"],
                location=loc.get("name", ""),
                url=url,
                source="plata",
                description=strip_html(row.get("content", "")),
                posted=(row.get("first_published") or row.get("updated_at") or "")[:10],
                remote="remote" in work_model.lower(),
                workplace=normalize_workplace(work_model),
            )
        )
    return jobs


def fetch_plata(slug: str) -> list[Job]:
    if slug != "plata":
        raise ValueError("Источник plata поддерживает только идентификатор plata")
    return parse_plata(slug, get_json("https://plata.careers/api-internal/jobs?content=true"))


def fetch_revolut(slug: str) -> list[Job]:
    if slug != "revolut":
        raise ValueError("Источник revolut поддерживает только идентификатор revolut")
    # На сервере нет сохранённой вручную страницы: HTTP 403 считается ошибкой источника.
    return parse_revolut(slug, get_text("https://www.revolut.com/careers/"))


def parse_revolut(slug: str, page: str) -> list[Job]:
    match = re.search(
        r"<script\b[^>]*id=[\"']__NEXT_DATA__[\"'][^>]*>(.*?)</script>", page, re.I | re.S
    )
    if not match:
        raise ValueError("Revolut: __NEXT_DATA__ не найден; формат страницы изменился")
    try:
        data = json.loads(match.group(1))
        positions = data["props"]["pageProps"]["positions"]
    except (ValueError, TypeError, KeyError) as error:
        raise ValueError("Revolut: позиции не найдены в __NEXT_DATA__; формат изменился") from error
    if not isinstance(positions, list):
        raise ValueError("Revolut: positions имеет неожиданный формат")
    jobs = []
    for row in positions:
        if not isinstance(row, dict) or not row.get("id") or not row.get("text"):
            raise ValueError("Revolut: строка позиции без id или названия")
        locations = row.get("locations") or []
        if not isinstance(locations, list):
            raise ValueError("Revolut: locations имеет неожиданный формат")
        names = []
        for loc in locations:
            if not isinstance(loc, dict):
                continue
            name, country = loc.get("name", ""), loc.get("country", "")
            if name and country and country.casefold() not in name.casefold():
                name = f"{name}, {country}"
            if name:
                names.append(name)
        remote = any(
            str(loc.get("type", "")).lower() == "remote"
            for loc in locations
            if isinstance(loc, dict)
        )
        jobs.append(
            Job(
                company=slug,
                title=row["text"],
                location="; ".join(dict.fromkeys(names)),
                url=f"https://www.revolut.com/careers/apply/{row['id']}/",
                source="revolut",
                description=strip_html(row.get("description", "")),
                remote=remote,
            )
        )
    return jobs


def parse_deel(slug: str, page: str) -> list[Job]:
    # Сайт отдаёт список в серверном Next.js Flight payload; JS не запускаем.
    for script in re.findall(r"<script\b[^>]*>(.*?)</script>", page, re.S):
        prefix = "self.__next_f.push("
        if not script.startswith(prefix):
            continue
        try:
            chunk = json.loads(script[len(prefix) : script.rfind(")")])
            if len(chunk) < 2 or not isinstance(chunk[1], str):
                continue
            match = re.search(r'"jobs"\s*:\s*', chunk[1])
            if not match:
                continue
            rows, _ = json.JSONDecoder().raw_decode(chunk[1][match.end() :])
        except (ValueError, TypeError):
            continue
        if not isinstance(rows, list):
            continue
        jobs = []
        for row in rows:
            a = row["attributes"]
            if a.get("is_listed") is False:
                continue
            locations = a.get("all_locations") or [a.get("location_name", "")]
            url = a["external_link"]
            location = ", ".join(filter(None, locations))
            jobs.append(
                Job(
                    company=slug,
                    title=a["title"],
                    location=location,
                    url=url,
                    source="deel",
                    description=strip_html(a.get("full_job_description", "")),
                    posted=(a.get("ashby_published_date") or "")[:10],
                    remote=any("remote" in loc.lower() for loc in locations),
                    compensation=compensation_from_text(
                        a.get("compensation_tier_summary", ""), url, location
                    ),
                )
            )
        return jobs
    raise ValueError("Deel: список вакансий не найден в странице; возможно, формат сайта изменился")


def fetch_workday(slug: str) -> list[Job]:
    sources = json.loads((HERE / "workday_sources.json").read_text(encoding="utf-8"))
    host, site = sources[slug]
    board = f"https://{host}.myworkdayjobs.com"
    api = f"{board}/wday/cxs/{host.split('.')[0]}/{site}"

    def post(body):
        headers = {
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": UA,
        }
        return read_workday(urllib.request.Request(f"{api}/jobs", body, headers), 10)

    def search(query):
        jobs = {}
        for offset in range(0, 100, 20):
            body = json.dumps(
                {"appliedFacets": {}, "limit": 20, "offset": offset, "searchText": query}
            ).encode()
            data = post(body)
            items = data["jobPostings"]
            for item in items:
                path = item.get("externalPath", "")
                if path.startswith("/job/") and title_ok(item.get("title", "")):
                    jobs.setdefault(
                        path,
                        Job(
                            company=slug,
                            title=item["title"],
                            location=item.get("locationsText", ""),
                            url=f"{board}/{site}{path}",
                            source="workday",
                        ),
                    )
            if len(items) < 20 or offset + 20 >= data["total"]:
                break
        return jobs

    queries = ("Software Engineer", "Python", "Backend Engineer", "AI Engineer")
    jobs = {}
    with ThreadPoolExecutor(max_workers=2) as pool:
        for matches in pool.map(search, queries):
            for path, job in matches.items():
                jobs.setdefault(path, job)

    def load(item):
        path, job = item
        if WORKDAY_BACKOFF.paused():
            job.details_unavailable = True
            return
        try:
            detail = get_json(f"{api}{path}", timeout=8, retries=1)["jobPostingInfo"]
        except (OSError, ValueError, KeyError):
            return
        job.description = strip_html(detail.get("jobDescription", ""))
        job.location = detail.get("location") or job.location

    # Give roles with a strong title signal priority in the detail budget.
    ranked = sorted(
        jobs.items(),
        key=lambda item: (
            -sum(
                weight
                for pattern, weight in TITLE_BONUS.items()
                if re.search(pattern, item[1].title, re.I)
            )
        ),
    )
    with ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(load, ranked[:25]))
    return list(jobs.values())


class _WoltCards(HTMLParser):
    """Read SSR anchors and their title / team / employment / location text."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.rows: list[dict[str, str]] = []
        self.row: dict[str, object] | None = None
        self.mode = ""

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attrs_dict = dict(attrs)
        if tag == "a" and re.fullmatch(r"/en/jobs/1/\d+", attrs_dict.get("href") or ""):
            self.row = {"href": attrs_dict["href"], "title": "", "meta": []}
            self.mode = ""
        elif self.row is not None and tag == "h3":
            self.mode = "title"
        elif self.row is not None and tag == "p":
            self.mode = "meta"

    def handle_data(self, data: str) -> None:
        if self.row is None or not self.mode:
            return
        if self.mode == "title":
            self.row["title"] = str(self.row["title"]) + data
        else:
            self.row["meta"].append(data)  # type: ignore[union-attr]

    def handle_endtag(self, tag: str) -> None:
        if tag in ("h3", "p"):
            self.mode = ""
        elif tag == "a" and self.row is not None:
            title = " ".join(str(self.row["title"]).split())
            meta = [" ".join(v.split()) for v in self.row["meta"] if v.strip()]
            if title:
                self.rows.append(
                    {
                        "href": str(self.row["href"]),
                        "title": title,
                        "location": meta[-1] if len(meta) >= 2 else "",
                        "department": meta[0] if meta else "",
                    }
                )
            self.row = None
            self.mode = ""


class _WoltPosting(HTMLParser):
    """Extract the official structured JobPosting payload from a detail page."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=False)
        self.in_jsonld = False
        self.parts: list[str] = []
        self.payloads: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attrs_dict = dict(attrs)
        if tag == "script" and attrs_dict.get("type") == "application/ld+json":
            self.in_jsonld = True
            self.parts = []

    def handle_data(self, data: str) -> None:
        if self.in_jsonld:
            self.parts.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag == "script" and self.in_jsonld:
            self.payloads.append("".join(self.parts))
            self.in_jsonld = False


def parse_wolt_index(page: str) -> list[dict[str, str]]:
    parser = _WoltCards()
    parser.feed(page)
    # Deduplicate stable URLs in the server-rendered index.
    return list({row["href"]: row for row in parser.rows}.values())


def parse_wolt_job_detail(page: str) -> dict[str, str]:
    parser = _WoltPosting()
    parser.feed(page)
    for raw in parser.payloads:
        try:
            obj = json.loads(raw)
        except (json.JSONDecodeError, TypeError):
            continue
        if isinstance(obj, dict) and obj.get("@type") == "JobPosting":
            return {
                "title": str(obj.get("title") or ""),
                "location": _posting_location(obj),
                "description": str(obj.get("description") or ""),
                "posted": str(obj.get("datePosted") or "")[:10],
                "valid_through": str(obj.get("validThrough") or "")[:10],
                "remote": "true" if obj.get("jobLocationType") == "TELECOMMUTE" else "false",
            }
    return {}


def _posting_location(posting: dict) -> str:
    locations = posting.get("jobLocation") or []
    if isinstance(locations, dict):
        locations = [locations]
    parts: list[str] = []
    for location in locations:
        address = (location.get("address") or {}) if isinstance(location, dict) else {}
        addresses = address if isinstance(address, list) else [address]
        for address_part in addresses:
            if not isinstance(address_part, dict):
                continue
            label = ", ".join(
                filter(
                    None,
                    [
                        str(address_part.get("addressLocality") or ""),
                        str(address_part.get("addressRegion") or ""),
                        str(address_part.get("addressCountry") or ""),
                    ],
                )
            )
            # Wolt currently puts the complete human-readable location string
            # in addressCountry (e.g. "Berlin, Germany").
            if label and label not in parts:
                parts.append(label)
    return "; ".join(parts)


def fetch_wolt(slug: str) -> list[Job]:
    """Fetch Wolt role cards and enrich up to 20 relevant titles from JSON-LD."""
    if slug != "wolt":
        raise ValueError("Источник wolt поддерживает только идентификатор wolt")
    index = get_text("https://careers.wolt.com/en/jobs", timeout=25, retries=2)
    cards = parse_wolt_index(index)
    if not cards:
        raise ValueError("Wolt: SSR-карточки вакансий не найдены")

    jobs: list[Job] = []
    for card in cards:
        url = "https://careers.wolt.com" + card["href"]
        job = Job(
            company=slug,
            title=card["title"],
            location=card["location"],
            url=url,
            source="wolt",
            remote=bool(re.search(r"remote", card["location"], re.I)),
        )
        jobs.append(job)

    def title_priority(job: Job) -> int:
        return sum(
            weight for pattern, weight in TITLE_BONUS.items() if re.search(pattern, job.title, re.I)
        )

    ranked = sorted((job for job in jobs if title_ok(job.title)), key=title_priority, reverse=True)[
        :20
    ]

    def enrich(job: Job) -> None:
        try:
            details = parse_wolt_job_detail(get_text(job.url, timeout=20, retries=1))
        except (OSError, ValueError):  # Leave the public listing available if its detail fails.
            return
        if details:
            job.title = details["title"] or job.title
            job.location = details["location"] or job.location
            job.description = strip_html(details["description"])
            job.posted = details["posted"]
            job.remote = details["remote"] == "true" or bool(
                re.search(r"remote", job.location, re.I)
            )

    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(enrich, ranked))
    return jobs


def fetch_indrive(slug: str) -> list[Job]:
    data = get_json("https://indrive.pinpointhq.com/en/postings.json", timeout=15, retries=2)
    return parse_indrive(slug, data)


def parse_indrive(slug: str, data: dict) -> list[Job]:
    jobs = []
    for row in data["data"]:
        url = row.get("url") or ""
        title = row.get("title") or ""
        if urlsplit(url).hostname != "indrive.pinpointhq.com" or not title:
            continue
        location = row.get("location") or {}
        workplace = normalize_workplace(row.get("workplace_type"))
        jobs.append(
            Job(
                slug,
                title,
                ", ".join(
                    dict.fromkeys(filter(None, [location.get("city"), location.get("name")]))
                ),
                url,
                "pinpoint",
                description="\n".join(
                    strip_html(row.get(field) or "")
                    for field in (
                        "description",
                        "key_responsibilities",
                        "skills_knowledge_expertise",
                        "benefits",
                    )
                ),
                remote=workplace == "remote",
                workplace=workplace,
            )
        )
    return jobs


FETCHERS = {
    "uscareers": lambda slug: fetch_us_careers(slug, Job, get_text, get_json, title_ok, strip_html),
    "itrelocate": lambda slug: fetch_itrelocate(slug, Job, get_text, title_ok),
    "regional": lambda slug: (fetch_employer if slug in EMPLOYER_FEEDS else fetch_regional)(
        slug, Job, get_text, title_ok, strip_html
    ),
    "pinpoint": fetch_indrive,
    "smartrecruiters-vn": lambda slug: fetch_smartrecruiters(slug, "vn"),
    "wolt": fetch_wolt,
    "greenhouse": fetch_greenhouse,
    "lever": fetch_lever,
    "ashby": fetch_ashby,
    "smartrecruiters": fetch_smartrecruiters,
    "workable": fetch_workable,
    "deel": fetch_deel,
    "pydantic": fetch_pydantic,
    "browseruse": fetch_browseruse,
    "plata": fetch_plata,
    "revolut": fetch_revolut,
    "workday": fetch_workday,
}


FALLBACK_PLATFORMS = ("ashby", "greenhouse", "lever", "workable")


def fallback_slugs(slug: str) -> dict[str, None]:
    lower = slug.lower()
    return dict.fromkeys((slug, lower, lower.replace("-", ""), lower + "ai"))


def probe_other_platforms(
    platform: str, slug: str, errors: list[str] | None = None
) -> tuple[str, str, list[Job]] | None:
    """Компания не нашлась — пробуем её на других платформах."""
    variants = fallback_slugs(slug)
    for other in FALLBACK_PLATFORMS:
        for v in variants:
            if other == platform and v == slug:
                continue
            try:
                jobs = FETCHERS[other](v)
            except Exception as e:  # noqa: BLE001
                if errors is not None and not (
                    isinstance(e, urllib.error.HTTPError) and e.code == 404
                ):
                    errors.append(f"{other}:{v}: {type(e).__name__}: {e}")
                continue
            if jobs:
                return other, v, jobs
    return None


# --------------------------------------------------------------------------
# Оценка
# --------------------------------------------------------------------------

_NON_PYTHON_TITLE = re.compile(
    r"\b(?:java|golang|go|ruby|php|typescript|node[.]?js)\b|\.net|\bc[+#]", re.I
)
_PYTHON_TOKEN = re.compile(r"\bpython\b", re.I)
_FRAMEWORK = re.compile(r"\b(?:fastapi|django|flask)\b", re.I)
_BACKEND = re.compile(r"\b(?:back[\s-]?end|api|integrations?)\b|б[эе]к[\s-]?[еэ]нд|интеграц", re.I)
_PLATFORM = re.compile(
    r"\b(?:platform|mlops|devops|infra(?:structure)?|developer (?:tools?|tooling|productivity|experience)|devex|automation)\b|"
    r"платформ|инструмент\w* для разработчиков|автоматизац",
    re.I,
)
_DATA = re.compile(
    r"\b(?:data engineer(?:ing)?|data platform|analytics engineer|dataops)\b|инженер\w* данных|дата[ -]инженер",
    re.I,
)
_AI = re.compile(
    r"\b(?:applied ai|gen ?ai|generative ai|llm|ai engineer|ai[ -]agents?|machine learning engineer|ml engineer|inference|rag)\b|"
    r"ии[ -]?агент|инженер\w* по машинному обучению|(?:ml|ai|llm)[\s‑–-]*(?:инженер|разработчик)",
    re.I,
)
_PLATFORM_WORK = re.compile(
    r"developer (?:tools?|tooling|experience|productivity)|\b(?:automation|mlops|model serving|self.service|"
    r"observability|deployment|kubernetes|infrastructure|terraform|ci/cd|distributed systems)\b|автоматизац|инфраструктур|развёртыван",
    re.I,
)
_DATA_WORK = re.compile(
    r"data pipelines?|data warehouse|stream (?:processing|ingestion)|batch processing|\b(?:etl|elt|spark|airflow|dbt|kafka)\b|"
    r"пайплайн|витрин\w* данных|хранилищ\w* данных|потоков\w* обработк",
    re.I,
)
_AI_WORK = re.compile(
    r"\b(?:llm|rag|retrieval|agentic|inference|model (?:serving|deployment|evaluation)|"
    r"machine learning|language models?|fine.tuning|ai[ -]agents?)\b|ии[ -]агент|машинн\w* обучен",
    re.I,
)
_OPTIONAL = re.compile(
    r"nice[ -]to[ -]have|\ba plus\b|bonus(?: points)?|optional|preferred|"
    r"желательно|будет плюсом|приветствуется|необязательн",
    re.I,
)
_OTHER_PRIMARY = re.compile(
    r"(?:primary|main) (?:programming )?language(?: is|:)\s*(?:java|golang|go|ruby|php|javascript|typescript|c[+#]|\.net)\b|"
    r"\b(?:java|golang|go|ruby|php|javascript|typescript)\b\s+(?:is )?(?:the|our) (?:primary|main) (?:language|stack)|"
    r"основн\w* (?:язык|стек)\s*[:–—-]?\s*(?:java|golang|go|ruby|php|javascript|typescript)",
    re.I,
)
_PYTHON_DUTY = re.compile(
    r"\b(?:build|develop|maintain|implement|write|own|strong|experience|proficiency|knowledge|required|production)\b|"
    r"разрабаты|разработк|написани|пишем|поддерж|уверенн|опыт|знани|требуе|стек",
    re.I,
)
_REQUIRED_HEADING = re.compile(
    r"^(?:requirements|qualifications|required qualifications|what you bring|"
    r"must[ -]haves?|требования|чего жд[её]м от (?:вас|тебя))\s*:",
    re.I,
)


def _job_fragments(description: str) -> list[str]:
    return [
        item.strip(" \t-•*")
        for item in re.split(r"[\r\n•●▪]+|(?<=[.!?])\s+|(?<=;)\s+", description)
        if item.strip(" \t-•*")
    ]


def _python_proof(description: str) -> str:
    section = ""
    for line in _job_fragments(description):
        if _OPTIONAL.search(line):
            if re.match(
                r"^(?:nice[ -]to[ -]have|preferred|bonus|optional|желательно|будет плюсом|приветствуется)",
                line,
                re.I,
            ):
                section = "optional"
            continue
        if _REQUIRED_HEADING.match(line):
            section = "required"
        elif re.match(r"^(?:benefits|what we offer|условия|мы предлагаем)\s*:", line, re.I):
            section = ""
        if (_PYTHON_TOKEN.search(line) or _FRAMEWORK.search(line)) and (
            _PYTHON_DUTY.search(line) or section == "required"
        ):
            if section != "optional" or re.search(r"\brequired\b|требуется", line, re.I):
                return line[:220]
    return ""


def python_is_relevant(title: str, description: str) -> bool:
    if _OTHER_PRIMARY.search(description):
        return False
    if _PYTHON_TOKEN.search(title) or _FRAMEWORK.search(title) or _python_proof(description):
        return True
    # Small board summaries often publish a technology list without full sentences.
    return (
        not _NON_PYTHON_TITLE.search(title)
        and not _OPTIONAL.search(description)
        and bool(
            re.fullmatch(
                r"\s*(?:stack:\s*)?python(?:[\s,;/]+(?:distributed systems|docker|"
                r"kafka|kubernetes|postgresql|redis|fastapi|django|flask|sql|airflow|"
                r"terraform|aws)){1,5}\s*",
                description,
                re.I,
            )
        )
    )


def title_ok(title: str, description: str | None = None) -> bool:
    """Use a coarse title gate for fetching details, then check mixed stacks."""
    t = title.lower()
    if any(re.search(pattern, t) for pattern in TITLE_EXCLUDE):
        return False
    if not any(re.search(pattern, t) for pattern in TITLE_INCLUDE):
        return False
    if description is not None and (
        _NON_PYTHON_TITLE.search(t) or _OTHER_PRIMARY.search(description)
    ):
        return python_is_relevant(title, description)
    return True


def classify_role(job: Job) -> tuple[str, list[str]]:
    """Return the most specific track and short excerpts from the job."""
    title, desc = job.title.strip(), job.description or ""
    evidence = _job_fragments(desc)
    proof = _python_proof(desc)
    python = python_is_relevant(title, desc)
    if (_NON_PYTHON_TITLE.search(title) or _OTHER_PRIMARY.search(desc)) and not python:
        return "", []

    def excerpt(pattern):
        return next(
            (
                line[:220]
                for line in evidence
                if pattern.search(line) and not _OPTIONAL.search(line)
            ),
            "",
        )

    def result(track, fragment):
        return track, list(dict.fromkeys(part for part in [title, fragment, proof] if part))[:3]

    if (
        _AI.search(title)
        and (fragment := excerpt(_AI_WORK))
        and (
            python
            or re.search(r"\b(?:llm|rag|inference)\b|ии[ -]агент", title + " " + fragment, re.I)
        )
    ):
        return result("applied-ai", fragment)
    if _DATA.search(title) and (fragment := excerpt(_DATA_WORK)):
        return result("data", fragment)
    if (
        _PLATFORM.search(title)
        and (fragment := excerpt(_PLATFORM_WORK))
        and (
            python
            or re.search(
                r"developer (?:tools?|tooling|productivity|experience)|devex|mlops", title, re.I
            )
        )
    ):
        return result("platform", fragment)
    if python and (
        _BACKEND.search(title)
        or _FRAMEWORK.search(title)
        or re.search(r"\b(?:engineer|developer)\b|разработчик|программист", title, re.I)
    ):
        return result("backend", excerpt(_BACKEND))
    return "", []


def score_job(job: Job) -> None:
    t, d = job.title.lower(), job.description.lower()
    score, matched, warnings = 0, [], []
    for pat, w in TITLE_BONUS.items():
        if re.search(pat, t):
            score += w
    for label, pat, w in SKILLS:
        if label == "Python" and not python_is_relevant(job.title, job.description):
            continue
        if re.search(pat, d) or re.search(pat, t):
            score += w
            matched.append(label)
    for label, pat, w in PENALTY:
        if re.search(pat, d):
            score += w
            warnings.append(label)
    job.score = max(0, min(100, score))
    job.matched, job.warnings = matched, warnings


# --------------------------------------------------------------------------
# Компании
# --------------------------------------------------------------------------


def load_companies(path: Path) -> list[tuple[str, str]]:
    out = []
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.split("#", 1)[0].strip()
        if not line:
            continue
        if ":" not in line:
            print(f"! пропускаю строку без платформы: {line}", file=sys.stderr)
            continue
        platform, slug = (s.strip() for s in line.split(":", 1))
        if platform not in FETCHERS:
            print(f"! неизвестная платформа '{platform}' в строке: {line}", file=sys.stderr)
            continue
        out.append((platform, slug))
    return out


def fetch_company(platform: str, slug: str):
    """Fetch one company, including its fallback, in the same worker."""
    status = None
    try:
        jobs = FETCHERS[platform](slug)
    except urllib.error.HTTPError as exc:
        if (
            platform in {"regional", "pinpoint", "smartrecruiters-vn", "itrelocate", "uscareers"}
            or (platform == "smartrecruiters" and exc.code == 403)
            or exc.code not in (403, 404)
        ):
            raise
        jobs, status = [], exc.code
    except (TimeoutError, GreenhouseUnavailable, urllib.error.URLError):
        if platform != "greenhouse" or slug not in {"affirm", "mercury", "clearstreet"}:
            raise
        jobs = fetch_greenhouse_board(slug, Job, get_text, title_ok, strip_html)
    # Workday: борд берётся из workday_sources.json, а поиск уже отфильтрован по названию,
    # поэтому ответ без подходящих вакансий — норма, а не признак переезда
    if jobs or (
        platform
        in {
            "plata",
            "regional",
            "pinpoint",
            "smartrecruiters-vn",
            "itrelocate",
            "uscareers",
            "workday",
        }
        and status is None
    ):
        return jobs, None, [], status
    probe_errors: list[str] = []
    found = probe_other_platforms(platform, slug, probe_errors)
    if found:
        jobs = found[2]
        for job in jobs:
            job.company = slug
    return jobs, found, probe_errors, status


def collect_company_results(companies, workers):
    queues = {"other": deque(), "greenhouse": deque(), "workday": deque()}
    for company in companies:
        group = company[0] if company[0] in ("greenhouse", "workday") else "other"
        queues[group].append(company)
    # Preserve platform request limits and reserve room for lighter work.
    limits = {"other": workers, "greenhouse": 2, "workday": 3}
    active = dict.fromkeys(queues, 0)
    pending = {}
    finished = 0
    started = time.monotonic()

    with ThreadPoolExecutor(max_workers=min(workers, len(companies))) as pool:
        while finished < len(companies):
            while len(pending) < workers and any(queues.values()):
                submitted = False
                for group, queue in queues.items():
                    if not queue or len(pending) == workers:
                        continue
                    competing = any(remaining for key, remaining in queues.items() if key != group)
                    if competing and active[group] >= limits[group]:
                        continue
                    company = queue.popleft()
                    pending[pool.submit(fetch_company, *company)] = (group, company)
                    active[group] += 1
                    submitted = True
                if not submitted:
                    break

            done, _ = wait(pending, timeout=15, return_when=FIRST_COMPLETED)
            if not done:
                print(
                    f"  … обработано {finished}/{len(companies)}, "
                    f"осталось {len(companies) - finished} · {int(time.monotonic() - started)} с",
                    flush=True,
                )
            for future in done:
                group, company = pending.pop(future)
                active[group] -= 1
                finished += 1
                yield company, future


DEFAULT_REGIONS = "us,eu,ca,cis,am,cy,ae,vn,remote"


def source_slug(company, source):
    return "itrelocate" if source == "itrelocate" else company.casefold()


def normalize_snapshot_companies(snapshot, configured_pairs):
    """Repair rows saved under an unambiguous fallback board name by older collectors."""
    if snapshot is None:
        return None
    configured = {slug.casefold(): slug for _, slug in configured_pairs}
    aliases = {}
    for slug in configured.values():
        for variant in fallback_slugs(slug):
            key = variant.casefold()
            if key not in configured:
                aliases.setdefault(key, set()).add(slug)
    changes = {}
    for index, row in enumerate(snapshot["jobs"]):
        if row.get("src") not in FALLBACK_PLATFORMS:
            continue
        candidates = aliases.get(row["c"].casefold())
        if candidates and len(candidates) == 1:
            changes[index] = dict(row, c=next(iter(candidates)))
    if not changes:
        return snapshot
    return dict(snapshot, jobs=[changes.get(i, row) for i, row in enumerate(snapshot["jobs"])])


def retain_previous_details(jobs, previous_rows):
    """Reuse known details for the same posting if its detail request failed."""
    incomplete = [job for job in jobs if job.details_unavailable]
    if not incomplete:
        return
    previous = {
        (canonical_job_url(row["u"]), row["c"].casefold(), row.get("src")): row
        for row in previous_rows
    }
    for job in incomplete:
        row = previous.get((canonical_job_url(job.url), job.company.casefold(), job.source))
        if row:
            job.description = job.description or row.get("desc", "")
            job.compensation = job.compensation or row.get("comp", [])
            job.mobility = row.get("mob") or {}


def select_jobs(all_jobs, regions=None, min_score=20, keywords=()):
    if regions is None:
        regions = set(DEFAULT_REGIONS.split(","))
    picked: list[Job] = []
    seen: set[str] = set()
    for j in sorted(all_jobs, key=lambda job: job.source == "itrelocate"):
        url_key = canonical_job_url(j.url)
        if url_key in seen or not title_ok(j.title, j.description):
            continue
        j.regions = sorted(classify_region(j.location, j.remote))
        if not regions & set(j.regions):
            continue
        blob = f"{j.title} {j.description}".lower()
        if keywords and not all(k.lower() in blob for k in keywords):
            continue
        score_job(j)
        j.role_group, j.role_evidence = classify_role(j)
        if j.score < min_score:
            continue
        previous_mobility = j.mobility if j.details_unavailable else None
        enrich_job(j)
        if previous_mobility:
            j.mobility = previous_mobility
        seen.add(url_key)
        picked.append(j)

    picked.sort(key=lambda j: (-j.score, j.company))
    return picked


def report_row(job: Job) -> dict:
    if not job.role_group and not job.role_evidence:
        job.role_group, job.role_evidence = classify_role(job)
    return {
        "c": job.company,
        "t": job.title,
        "l": job.location,
        "u": job.url,
        "s": job.score,
        "desc": job.description,
        "d": job.posted,
        "r": job.regions,
        "m": job.matched,
        "w": job.warnings,
        "n": job.is_new,
        "f": job.first_seen,
        "src": job.source,
        "comp": job.compensation,
        "mob": job.mobility,
        "workplace": job.workplace,
        "apply": job.apply_url,
        "role_group": job.role_group,
        "role_evidence": job.role_evidence,
        **({"listing": job.listing_url} if job.listing_url else {}),
        **({"details_unavailable": True} if job.details_unavailable else {}),
    }


def job_from_row(row):
    job = Job(
        company=row.get("c", ""),
        title=row.get("t", ""),
        location=row.get("l", ""),
        url=row.get("u", ""),
        source=row.get("src", ""),
        description=row.get("desc", ""),
        posted=row.get("d", ""),
        regions=row.get("r", []),
        score=row.get("s", 0),
        matched=row.get("m", []),
        warnings=row.get("w", []),
        is_new=row.get("n", False),
        first_seen=row.get("f", ""),
        compensation=row.get("comp", []),
        mobility=row.get("mob", {}),
        workplace=row.get("workplace", ""),
        apply_url=row.get("apply", ""),
        role_group=row.get("role_group", ""),
        role_evidence=row.get("role_evidence", []),
        listing_url=row.get("listing", ""),
        details_unavailable=bool(row.get("details_unavailable")),
    )
    if not job.role_group and not job.role_evidence:
        job.role_group, job.role_evidence = classify_role(job)
    return job
