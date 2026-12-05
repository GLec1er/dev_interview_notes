"""Public listings from Costco IT, Amazon Jobs and Phenom career sites."""

import json
import re
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlencode, urljoin, urlsplit

from .bank_of_america import fetch as fetch_bank_of_america
from .finance_career_sites import fetch_jpmorgan
from .goldman_sachs import fetch as fetch_goldman_sachs

PHENOM = {
    "lowes": "https://talent.lowes.com/us/en",
    "usbank": "https://careers.usbank.com/global/en",
    "fis": "https://careers.fisglobal.com/us/en",
    "mastercard": "https://careers.mastercard.com/us/en",
}
COSTCO = "https://phf.tbe.taleo.net/phf02/ats/careers/v2/"
COSTCO_INDEX = COSTCO + "searchResults?org=COSTCO&cws=41"
AMAZON = "https://www.amazon.jobs"
QUERIES = ("Python", "Software Engineer", "Data Engineer")


class CareerLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []
        self.href = None
        self.text = []

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self.href = dict(attrs).get("href")
            self.text = []

    def handle_data(self, data):
        if self.href:
            self.text.append(data)

    def handle_endtag(self, tag):
        if tag == "a" and self.href:
            self.links.append((self.href, " ".join(" ".join(self.text).split())))
            self.href = None


def costco_links(page):
    parser = CareerLinks()
    parser.feed(page)
    for href, title in parser.links:
        url = urljoin(COSTCO_INDEX, href)
        parts = urlsplit(url)
        query = parse_qs(parts.query)
        if (
            parts.scheme == "https"
            and parts.hostname == "phf.tbe.taleo.net"
            and parts.path.endswith("/viewRequisition")
            and query.get("org") == ["COSTCO"]
            and query.get("rid")
            and title
            and title.casefold() not in {"view", "apply"}
        ):
            yield query["rid"][0], url, title


def fetch_costco(make_job, get_text, title_ok, strip_html):
    cards = {
        rid: (url, title)
        for rid, url, title in costco_links(get_text(COSTCO_INDEX, timeout=16, retries=1))
    }
    if not cards:
        raise ValueError("Costco IT: список вакансий не распознан")
    rows = [(url, title) for url, title in cards.values() if title_ok(title)][:20]

    def read(item):
        url, title = item
        try:
            page = get_text(url, timeout=12, retries=1)
        except HTTPError as exc:
            if exc.code in (404, 410):
                return None
            raise
        description = strip_html(page)
        if not description or "Order Number" not in description:
            raise ValueError("Costco IT: описание вакансии не распознано")
        location = re.search(r"\bLocation\s+(.{2,110}?)\s+Order Number\b", description)
        return make_job(
            "costco",
            title,
            location[1] if location else "United States",
            url,
            "uscareers",
            description=description,
        )

    with ThreadPoolExecutor(max_workers=2) as pool:
        return [job for job in pool.map(read, rows) if job is not None]


def phenom_rows(page):
    marker = re.search(r"\bphApp\.ddo\s*=\s*", page)
    if not marker:
        raise ValueError("Карьерный сайт не вернул данные поиска")
    payload, _ = json.JSONDecoder().raw_decode(page, marker.end())
    rows = payload.get("eagerLoadRefineSearch", {}).get("data", {}).get("jobs")
    if not isinstance(rows, list):
        raise ValueError("Карьерный сайт не вернул список вакансий")
    return rows


def fetch_phenom(slug, make_job, get_text, title_ok, strip_html):
    base = PHENOM[slug]
    jobs = {}
    for query in QUERIES:
        url = f"{base}/search-results?" + urlencode({"keywords": query})
        for row in phenom_rows(get_text(url, timeout=12, retries=1)):
            title = row.get("title") or ""
            seq = row.get("jobSeqNo") or ""
            if not title_ok(title) or not re.fullmatch(r"[A-Za-z0-9_-]+", seq):
                continue
            url = f"{base}/job/{seq}"
            places = row.get("multi_location") or []
            location = "; ".join(places) if isinstance(places, list) else ""
            location = location or row.get("cityStateCountry") or row.get("location") or ""
            apply = row.get("applyUrl") or ""
            if not apply.startswith("https://"):
                apply = url
            teaser = strip_html(row.get("descriptionTeaser") or "")
            jobs.setdefault(
                seq,
                make_job(
                    slug,
                    title,
                    location,
                    url,
                    "uscareers",
                    description=teaser,
                    posted=(row.get("postedDate") or "")[:10],
                    remote=bool(re.search(r"\bremote\b", location, re.I)),
                    apply_url=apply,
                ),
            )
    return list(jobs.values())


def fetch_amazon(make_job, get_json, strip_html):
    jobs = {}
    for query in ("Python", "Backend Engineer", "Data Engineer"):
        params = urlencode(
            {
                "base_query": query,
                "loc_query": "United States",
                "country[]": "USA",
                "result_limit": 30,
            }
        )
        payload = get_json(f"{AMAZON}/en/search.json?{params}", timeout=12, retries=1)
        for row in payload["jobs"]:
            path = row.get("job_path") or ""
            title = row.get("title") or ""
            if not path.startswith("/en/jobs/") or not title:
                continue
            url = AMAZON + path
            desc = "\n\n".join(
                strip_html(row.get(k) or "")
                for k in ("description", "basic_qualifications", "preferred_qualifications")
            )
            location = row.get("location") or row.get("normalized_location") or ""
            date = row.get("posted_date") or ""
            jobs.setdefault(
                url,
                make_job(
                    "amazon",
                    title,
                    location,
                    url,
                    "uscareers",
                    description=desc,
                    posted=date[:10] if re.match(r"\d{4}-\d{2}-\d{2}", date) else "",
                ),
            )
    return list(jobs.values())


def fetch(slug, make_job, get_text, get_json, title_ok, strip_html):
    if slug == "costco":
        return fetch_costco(make_job, get_text, title_ok, strip_html)
    if slug == "amazon":
        return fetch_amazon(make_job, get_json, strip_html)
    if slug == "goldmansachs":
        return fetch_goldman_sachs(make_job, title_ok)
    if slug == "bankofamerica":
        return fetch_bank_of_america(make_job, get_text, title_ok, strip_html)
    if slug == "jpmorgan":
        return fetch_jpmorgan(make_job, get_json, title_ok, strip_html)
    return fetch_phenom(slug, make_job, get_text, title_ok, strip_html)


def greenhouse_routes(page):
    marker = re.search(r"window\.__remixContext\s*=\s*", page)
    if not marker:
        raise ValueError("Greenhouse: публичная доска не вернула данные")
    payload, _ = json.JSONDecoder().raw_decode(page, marker.end())
    return payload["state"]["loaderData"].values()


def fetch_greenhouse_board(slug, make_job, get_text, title_ok, strip_html):
    """Use the public board when Greenhouse's JSON API is timing out."""
    board = f"https://job-boards.greenhouse.io/{slug}"

    def page(number):
        address = board if number == 1 else f"{board}?page={number}"
        routes = greenhouse_routes(get_text(address, timeout=10, retries=1))
        posts = next((route["jobPosts"] for route in routes if "jobPosts" in route), None)
        if not posts or posts.get("page") != number:
            raise ValueError("Greenhouse: страница доски не распознана")
        return posts

    first = page(1)
    if first["total_pages"] > 8:
        raise ValueError("Greenhouse: публичная доска превышает лимит страниц")
    items = list(first["data"])
    for number in range(2, first["total_pages"] + 1):
        items.extend(page(number)["data"])
    jobs = {}
    for item in items:
        title = item["title"]
        if not title_ok(title):
            continue
        url = f"{board}/jobs/{int(item['id'])}"
        location = item.get("location") or ""
        jobs.setdefault(
            url,
            make_job(
                slug,
                title,
                location,
                url,
                "greenhouse",
                posted=(item.get("published_at") or "")[:10],
                remote=bool(re.search(r"\bremote\b", location, re.I)),
                details_unavailable=True,
            ),
        )

    def read(job):
        try:
            routes = greenhouse_routes(get_text(job.url, timeout=8, retries=1))
            detail = next((route["jobPost"] for route in routes if "jobPost" in route), None)
            if detail and isinstance(detail.get("content"), str):
                job.description = strip_html(detail["content"])
                job.details_unavailable = False
        except (OSError, ValueError, KeyError):
            return

    with ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(read, list(jobs.values())[:16]))
    return list(jobs.values())
