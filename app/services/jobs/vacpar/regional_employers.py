"""Public career feeds for additional regional employers."""

import json
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from urllib.parse import urlencode, urljoin, urlsplit

from .regional_sources import vacancy_body

HTML_BOARDS = {
    "avito": (
        "https://career.avito.com/publications/razrabotka/",
        r"/publications/razrabotka/[0-9a-f-]{36}/",
        "",
        "Russia",
    ),
    "aviasales": (
        "https://www.aviasales.ru/about/vacancies",
        r"/about/vacancies/\d+/?",
        "title-2-bold-",
        "",
    ),
    "tochka": (
        "https://hr.tochka.com/vacancies/it/",
        r"/vacancies/catalog/[^/]+/",
        "vacancy-card_vacancyName__",
        "Russia",
    ),
    "mts": (
        "https://job.mts.ru/vacancies?cat=rabota-v-it",
        r"/vacancy/\d+",
        "vacancy-card__title",
        "Russia",
    ),
    "scalable": (
        "https://scalablesolutions.io/careers/vacancies/",
        r"/careers/vacancy/[^/]+",
        "text-headline1",
        "",
    ),
    "halyk": (
        "https://halykbank.kz/en/about/career/vacancies",
        r"/en/about/career/vacancies-inner/\d+",
        "text-lg font-bold",
        "Kazakhstan",
    ),
}


def career_text(get_text, url, timeout=14):
    try:
        return get_text(url, timeout=timeout, retries=1)
    except OSError as error:
        # Apple's curl validates against the system trust store on macOS.
        if sys.platform != "darwin" or "CERTIFICATE_VERIFY_FAILED" not in str(error):
            raise
        result = subprocess.run(
            [
                "/usr/bin/curl",
                "--fail",
                "--silent",
                "--show-error",
                "--location",
                "--proto",
                "=https",
                "--proto-redir",
                "=https",
                "--max-redirs",
                "4",
                "--max-time",
                str(timeout),
                "--user-agent",
                "VacPar/1.0",
                url,
            ],
            capture_output=True,
            encoding="utf-8",
            timeout=timeout + 2,
        )
        if result.returncode:
            raise OSError(result.stderr.strip()) from error
        return result.stdout


class Cards(HTMLParser):
    def __init__(self, index, path, title_class):
        super().__init__(convert_charrefs=True)
        self.index, self.path, self.title_class = index, path, title_class
        self.url = ""
        self.title_tag = ""
        self.text = []
        self.title = []
        self.rows = {}

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if tag == "a":
            url = urlsplit(urljoin(self.index, attrs.get("href") or ""))
            if (
                url.scheme == "https"
                and url.netloc == urlsplit(self.index).netloc
                and re.fullmatch(self.path, url.path)
            ):
                self.url = url._replace(query="", fragment="").geturl()
                self.text, self.title = [], []
        if self.url and self.title_class and self.title_class in (attrs.get("class") or ""):
            self.title_tag = tag

    def handle_data(self, value):
        if self.url:
            self.text.append(value)
            if self.title_tag:
                self.title.append(value)

    def handle_endtag(self, tag):
        if tag == self.title_tag:
            self.title_tag = ""
        if tag != "a" or not self.url:
            return
        title = " ".join(" ".join(self.title if self.title_class else self.text).split())
        if title:
            self.rows.setdefault(self.url, (title, " ".join(" ".join(self.text).split())))
        self.url, self.title_tag = "", ""


def job_schema(page):
    for raw in re.findall(
        r'<script\b[^>]*type=["\']application/ld\+json["\'][^>]*>(.*?)</script>', page, re.I | re.S
    ):
        try:
            data = json.loads(raw)
        except ValueError:
            continue
        entries = (
            data
            if isinstance(data, list)
            else data.get("@graph", [data])
            if isinstance(data, dict)
            else []
        )
        for entry in entries:
            if isinstance(entry, dict) and entry.get("@type") == "JobPosting":
                return entry
    return {}


def location_text(*values):
    return ", ".join(dict.fromkeys(text for text in values if text))


def workplace(text):
    if re.search(r"гибрид|\bhybrid\b", text, re.I):
        return "hybrid"
    if re.search(r"\b(?:удал[её]н\w*|remote)\b", text, re.I):
        return "remote"
    if re.search(r"\b(?:офисный|onsite)\b", text, re.I):
        return "onsite"
    return ""


def salary(url, low, high, currency="RUB", period="unknown"):
    if not all(value is None or isinstance(value, (int, float)) for value in (low, high)):
        return []
    if low is None and high is None:
        return []
    if low is not None and high is not None:
        text = f"{low:,}–{high:,} {currency}"
    else:
        text = (
            f"{'от' if low is not None else 'до'} {low if low is not None else high:,} {currency}"
        )
    return [
        {
            "text": text.replace(",", " "),
            "currency": currency,
            "kind": "salary",
            "period": period,
            "min": low,
            "max": high,
            "url": url,
        }
    ]


def html_jobs(slug, Job, get_text, title_ok, strip_html):
    index, path, title_class, country = HTML_BOARDS[slug]
    parser = Cards(index, path, title_class)
    parser.feed(career_text(get_text, index))
    if slug == "halyk":
        parser.feed(career_text(get_text, index + "/2"))
    if not parser.rows:
        raise ValueError(f"{slug}: HTML-доска не вернула распознаваемые карточки")
    jobs = [
        Job(slug, title, country, url, "career", description="")
        for url, (title, _) in parser.rows.items()
    ]

    archived = set()

    def enrich(job):
        card = parser.rows[job.url][1]
        try:
            detail = career_text(get_text, job.url, timeout=10)
        except (OSError, subprocess.TimeoutExpired):
            return False
        body = strip_html(vacancy_body(detail))
        if slug == "mts" and "Вакансия в архиве" in body[:500]:
            archived.add(job.url)
            return True
        schema = job_schema(detail)
        # Some structured descriptions are just a short summary.
        job.description = body or strip_html(schema.get("description") or "")
        posted = schema.get("datePosted") or ""
        job.posted = posted[:10] if isinstance(posted, str) else ""
        addresses = schema.get("jobLocation") or []
        if isinstance(addresses, dict):
            addresses = [addresses]
        locations = [(address.get("address") or {}).get("addressLocality") for address in addresses]
        if slug == "scalable":
            match = re.search(r"\bLocation\s+(.+?)(?:\s+Experience\b|$)", card, re.I)
            job.location = match.group(1).strip() if match else ""
            job.workplace = workplace(job.location)
        if slug == "aviasales" and re.search(
            r"в любой точке мира|work from anywhere in the world", body, re.I
        ):
            job.location, job.workplace = "Worldwide", "remote"
        if slug == "avito":
            location = re.search(
                r'<span[^>]+class="page-info__link-wrap-text"[^>]*>(.*?)</span>', detail, re.S
            )
            if location:
                card = strip_html(location.group(1))
            job.workplace = workplace(card)
        if slug in {"tochka", "avito", "mts"}:
            if not locations:
                locations = [
                    city
                    for city in (
                        "Москва",
                        "Санкт-Петербург",
                        "Екатеринбург",
                        "Новосибирск",
                        "Казань",
                    )
                    if re.search(rf"\b{city}\b", card, re.I)
                ]
            job.workplace = (
                "remote" if schema.get("jobLocationType") == "TELECOMMUTE" else workplace(card)
            )
            job.location = location_text(*locations, country)
        if slug == "halyk" and re.search(r"\bАлматы\b", card):
            job.location = location_text("Алматы", country)
        job.remote = job.workplace == "remote"
        pay = schema.get("baseSalary") or {}
        pay_amount = pay.get("value") or {}
        if isinstance(pay_amount, dict) and pay.get("currency"):
            low, high = pay_amount.get("minValue"), pay_amount.get("maxValue")
            fixed = pay_amount.get("value")
            low, high = (fixed, fixed) if fixed is not None else (low, high)
            if all(amount is None or isinstance(amount, (int, float)) for amount in (low, high)):
                period = {"HOUR": "hour", "MONTH": "month", "YEAR": "year"}.get(
                    pay_amount.get("unitText"), "unknown"
                )
                job.compensation = salary(job.url, low, high, pay["currency"], period)
        return True

    matching = [job for job in jobs if title_ok(job.title)][:32]
    with ThreadPoolExecutor(max_workers=3) as pool:
        missing = sum(not ok for ok in pool.map(enrich, matching))
    if missing:
        print(f"  ! {slug}: описания недоступны для {missing} вакансий", file=sys.stderr)
    return [job for job in jobs if job.url not in archived]


def fetch_sber(Job, get_text, strip_html):
    host = "https://rabota.sber.ru"
    endpoint = host + "/public/app-candidate-public-api-gateway/api/v1/publications"
    jobs = {}
    for term in ("Python", "LLM", "Data Engineer"):
        url = endpoint + "?" + urlencode({"skip": 0, "take": 45, "searchString": term})
        rows = json.loads(career_text(get_text, url))["data"]["vacancies"]
        for row in rows:
            identifier = str(row.get("internalId") or "")
            if not identifier.isdigit() or row.get("companyShortName") != "PAOSberbank":
                continue
            location = location_text(row.get("city"), row.get("region"), "Russia")
            description = "\n".join(
                strip_html(row.get(key) or "")
                for key in ("introduction", "duties", "requirements", "conditions")
            )
            link = f"{host}/search/{identifier}/"
            jobs[identifier] = Job(
                "sber",
                row["title"],
                location,
                link,
                "career",
                description=description,
                posted=(row.get("publicationDate") or "")[:10],
                compensation=salary(link, row.get("salary_min"), row.get("salary_max")),
            )
    return list(jobs.values())


def fetch_alfa(Job, get_text, strip_html):
    host = "https://job.alfabank.ru"
    jobs = {}
    for term in ("Python", "Backend", "Data Engineer", "LLM"):
        url = host + "/api/vacancies?" + urlencode({"text": term, "take": 50})
        records = json.loads(career_text(get_text, url))["items"]
        for row in records:
            if row.get("isInternal") or row.get("isHidden"):
                continue
            slug = row.get("slug") or ""
            if not slug.startswith("/") or slug.startswith("//"):
                continue
            name = row["name"]
            location = {
                "moskva": "Москва",
                "sankt-peterburg": "Санкт-Петербург",
                "ekaterinburg": "Екатеринбург",
            }.get(slug.split("/")[1], "")
            description = row.get("descriptionText") or strip_html(row.get("description") or "")
            link = host + "/vacancies" + slug
            jobs[link] = Job(
                "alfabank",
                name,
                location_text(location, "Russia"),
                link,
                "career",
                description=description,
                posted=(row.get("createdAt") or "")[:10],
            )
    return list(jobs.values())


def fetch_vng(Job, get_text, strip_html):
    host = "https://career.vng.com.vn"
    index = host + "/en/job-search"

    def fetch_page(number):
        page = career_text(get_text, f"{index}?page={number}")
        data = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', page, re.S)
        if not data:
            raise ValueError("VNG careers page is missing its public jobs data")
        return json.loads(data.group(1))["props"]["pageProps"]

    first = fetch_page(1)
    with ThreadPoolExecutor(max_workers=3) as pool:
        pages = pool.map(fetch_page, range(2, min(int(first["pages"]), 12) + 1))
        rows = first["jobs"] + [row for page in pages for row in page["jobs"]]
    jobs = {}
    for row in rows:
        slug = row.get("slug") or ""
        if not re.fullmatch(r"[0-9]+-[a-z0-9-]+", slug):
            continue
        location = location_text(row.get("location"), "Vietnam")
        jobs[slug] = Job(
            "vng",
            row["title"],
            location,
            f"{index}/detail/{slug}",
            "career",
            description=strip_html(row.get("description") or row.get("summary") or ""),
        )
    return list(jobs.values())


SOURCES = {*HTML_BOARDS, "sber", "alfabank", "vng"}


def fetch_employer(slug, Job, get_text, title_ok, strip_html):
    if slug == "sber":
        return fetch_sber(Job, get_text, strip_html)
    if slug == "alfabank":
        return fetch_alfa(Job, get_text, strip_html)
    if slug == "vng":
        return fetch_vng(Job, get_text, strip_html)
    return html_jobs(slug, Job, get_text, title_ok, strip_html)
