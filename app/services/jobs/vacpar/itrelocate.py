"""Public ITRelocate listings and job pages."""

import json
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from html import unescape
from itertools import zip_longest
from time import sleep
from urllib.error import HTTPError
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit, urlunsplit

BASE = "https://itrelocate.ru"
COUNTRIES = {
    "kazakhstan": "Kazakhstan",
    "georgia": "Грузия",
    "cyprus": "Cyprus",
    "armenia": "Armenia",
    "uae": "United Arab Emirates",
    "usa": "United States",
    "germany": "Germany",
    "serbia": "Serbia",
}
COUNTRY_CODES = {
    code: COUNTRIES[slug]
    for code, slug in {
        "KZ": "kazakhstan",
        "GE": "georgia",
        "CY": "cyprus",
        "AM": "armenia",
        "AE": "uae",
        "US": "usa",
        "DE": "germany",
        "RS": "serbia",
    }.items()
}
FORMATS = {"Удалённо": "remote", "Гибрид": "hybrid", "Офис": "onsite"}

# The large country catalogues have public role pages. Sample their recent postings.
SECTIONS = (
    [(f"/{country}", 3, 32) for country in ("kazakhstan", "georgia", "cyprus", "armenia", "serbia")]
    + [
        (f"/{country}/{role}", 1, 10)
        for country in ("uae", "usa", "germany")
        for role in ("python", "backend", "ai-engineer", "data-engineer")
    ]
    + [("/relocation", 3, 32)]
)
DETAIL_LIMIT = 130

ROW = re.compile(r'<a\b[^>]*\bclass="row"[^>]*\bhref="(/jobs/\d+-[^"?#]+)"[^>]*>(.*?)</a>', re.S)
TITLE = re.compile(r'<div class="ti">([^<]+)</div>')
JSON_LD = re.compile(r'<script\b[^>]*\btype="application/ld\+json"[^>]*>(.*?)</script>', re.S)
APPLY = re.compile(r'<a\b[^>]*\bclass="apply"[^>]*\bhref="([^"]+)"', re.S)


def canonical_job_url(url):
    parts = urlsplit(url)
    query = [
        (k, v)
        for k, v in parse_qsl(parts.query, keep_blank_values=True)
        if not (k.lower().startswith("utm_") or k.lower() == "gh_src")
    ]
    return urlunsplit(
        (parts.scheme.lower(), parts.netloc.lower(), parts.path.rstrip("/"), urlencode(query), "")
    )


def posting_node(node):
    if isinstance(node, dict):
        if node.get("@type") == "JobPosting":
            return node
        node = node.get("@graph", [])
    if isinstance(node, list):
        return next((posting for item in node if (posting := posting_node(item))), None)
    return None


def parse_posting(page, url, country, workplace, relocation, make_job, today=None):
    data = None
    for script in JSON_LD.findall(page):
        try:
            data = posting_node(json.loads(script))
        except ValueError:
            continue
        if data:
            break
    if not data:
        raise ValueError(f"ITRelocate: отсутствует JobPosting {url}")
    today = today or date.today()
    valid = str(data.get("validThrough") or "")[:10]
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", valid) and valid < today.isoformat():
        return None
    apply_match = APPLY.search(page)
    original = unescape(apply_match[1]) if apply_match else ""
    target = urlsplit(original)
    if (
        target.scheme not in {"https", "http"}
        or not target.netloc
        or target.hostname in {"itrelocate.ru", "www.itrelocate.ru"}
    ):
        return None
    org = data.get("hiringOrganization") or {}
    company = org.get("name", "").strip()
    title = data.get("title", "").strip()
    if not company or not title:
        raise ValueError(f"ITRelocate: отсутствует работодатель или название {url}")
    places = data.get("jobLocation") or []
    if isinstance(places, dict):
        places = [places]
    locations = []
    for place in places:
        address = place.get("address") or {}
        code = address.get("addressCountry") or country
        if isinstance(code, dict):
            code = code.get("name", country)
        nation = COUNTRY_CODES.get(code, code)
        locations.append(
            ", ".join(dict.fromkeys(filter(None, (address.get("addressLocality"), nation))))
        )
    location = "; ".join(dict.fromkeys(filter(None, locations))) or country
    remote = workplace == "remote" or data.get("jobLocationType") == "TELECOMMUTE"
    return make_job(
        company,
        title,
        location,
        original,
        "itrelocate",
        description=data.get("description") or "",
        posted=str(data.get("datePosted") or "")[:10],
        remote=remote,
        workplace=workplace or ("remote" if remote else ""),
        apply_url=original,
        listing_url=url,
        relocation_tag=relocation,
    )


# Пустая подборка: раньше — пустой ItemList, теперь — текст «По этим фильтрам вакансий нет»
EMPTY_LISTING = re.compile(r"По этим фильтрам вакансий нет|>\s*0 вакансий\s*<", re.I)


def is_empty_listing(page):
    if "ItemList" in page and re.search(r'"itemListElement"\s*:\s*\[\s*\]', page):
        return True
    return bool(EMPTY_LISTING.search(page))


def fetch(slug, make_job, get_text, title_ok):
    if slug != "itrelocate":
        raise ValueError("Источник ITRelocate поддерживает идентификатор itrelocate")

    def get(path):
        sleep(0.12)
        return get_text(urljoin(BASE, path), timeout=12, retries=1)

    unique = {}
    groups = []
    for section, max_pages, limit in SECTIONS:
        group = []
        country = COUNTRIES.get(section.split("/")[1], "")
        for number in range(1, max_pages + 1):
            page = get(section if number == 1 else f"{section}?page={number}")
            rows = ROW.findall(page)
            if not rows:
                if is_empty_listing(page):
                    break
                raise ValueError(f"ITRelocate: каталог не распознан ({section})")
            for path, body in rows:
                title = TITLE.search(body)
                if not title or not title_ok(unescape(title[1])):
                    continue
                relocation = ">Релокация</span>" in body
                if path in unique:
                    previous_country, workplace, flag = unique[path]
                    unique[path] = (previous_country or country, workplace, flag or relocation)
                    continue
                workplace = next(
                    (mode for label, mode in FORMATS.items() if f">{label}</span>" in body), ""
                )
                unique[path] = (country, workplace, relocation)
                group.append(path)
                if len(group) >= limit:
                    break
            if len(group) >= limit or f'href="{section}?page={number + 1}"' not in page:
                break
        if group:
            groups.append(group)
    # Interleave sections so the detail budget covers the smaller countries as well.
    paths = [path for round_ in zip_longest(*groups) for path in round_ if path][:DETAIL_LIMIT]

    def load(path):
        try:
            page = get(path)
        except HTTPError as exc:
            if exc.code in {404, 410}:
                return None
            raise
        return parse_posting(page, urljoin(BASE, path), *unique[path], make_job)

    with ThreadPoolExecutor(max_workers=2) as pool:
        return [job for job in pool.map(load, paths) if job is not None]
