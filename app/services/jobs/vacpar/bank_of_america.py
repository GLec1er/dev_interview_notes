"""Bank of America public career search page adapter."""

from __future__ import annotations

import json
import re
from concurrent.futures import ThreadPoolExecutor
from html import unescape
from urllib.parse import urljoin, urlsplit

BASE = "https://careers.bankofamerica.com"
SEARCH = BASE + "/en-us/job-search/q-software-developer"


def _listing(html):
    # Use each card's nearby plain text for its location and date, keyed by its URL.
    cards = {}
    for match in re.finditer(
        r'<div class="job-search-tile">(.*?)(?=<div class="job-search-tile">|</main>|</section>)',
        html,
        re.S,
    ):
        block = match.group(1)
        a = re.search(r'<a[^>]+href="([^"]*/job-detail/[^"?]+)"[^>]*>(.*?)</a>', block, re.S)
        if not a:
            continue
        href = urljoin(BASE, a.group(1))
        if urlsplit(href).hostname != urlsplit(BASE).hostname:
            continue
        title = unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", a.group(2))).strip())
        plain = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", block))
        location = re.search(r"Location\s+(.+?)(?:\s+(?:Posted|Date)\b|$)", plain, re.I)
        posted = re.search(r"Posted\s+(\d{2}/\d{2}/\d{4})", plain, re.I)
        cards[href] = (
            title,
            unescape(location.group(1)).strip() if location else "United States",
            (posted.group(1)[6:10] + "-" + posted.group(1)[:2] + "-" + posted.group(1)[3:5])
            if posted
            else "",
        )
    if not cards:
        raise ValueError("Bank of America search page did not expose job cards")
    return cards


def _description(page):
    # BofA includes the full description as JSON-LD on the official detail page.
    for match in re.finditer(
        r'<script[^>]*type=["\']application/ld\+json["\'][^>]*>(.*?)</script>', page, re.S | re.I
    ):
        try:
            data = json.loads(match.group(1))
        except (ValueError, TypeError):
            continue
        if isinstance(data, dict) and data.get("description"):
            # The schema description is only a short teaser; use the full official page body below.
            if len(data["description"]) > 500:
                return data["description"]
    body = re.search(
        r'<div class="job-description-body__internal job__external[^>]*>(.*?)</div>\s*<div class="job-description-body__video-wrapper',
        page,
        re.S,
    )
    if body:
        return body.group(1)
    return ""


def fetch(make_job, get_text, title_ok, strip_html):
    page = get_text(SEARCH, timeout=16, retries=1)
    cards = _listing(page)

    def read(item):
        url, (title, location, posted) = item
        description = ""
        try:
            description = strip_html(_description(get_text(url, timeout=8, retries=1)))
        except (OSError, ValueError):
            pass
        return make_job(
            "bankofamerica",
            title,
            location,
            url,
            "uscareers",
            description=description,
            posted=posted,
            apply_url=url,
        )

    matching = [(url, fields) for url, fields in cards.items() if title_ok(fields[0])]
    with ThreadPoolExecutor(max_workers=2) as pool:
        return list(pool.map(read, matching[:15]))
