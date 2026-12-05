"""Public career-page adapters for regional employers."""

import re
import sys
from html.parser import HTMLParser
from urllib.parse import parse_qs, urljoin, urlsplit

SOURCES = {
    "yandex": ("Russia", "https://yandex.ru/jobs/vacancies"),
    "tbc": ("Georgia", "https://jobs.ge/en/?client=tbc&view=client"),
    "kolesa": ("Kazakhstan", "https://kolesa.group/career/job"),
    "kaspi": ("Kazakhstan", "https://job.kaspi.kz/search?categories=33"),
}

PATHS = {
    "yandex": r"/jobs/vacancies/[^/]+-\d+/?",
    "kolesa": r"/career/job/[^/]+/?",
    "kaspi": r"/vacancy/[^/]+/?",
}


class VacancyLinks(HTMLParser):
    def __init__(self, slug, index_url):
        super().__init__(convert_charrefs=True)
        self.slug = slug
        self.index_url = index_url
        self.current = None
        self.text = []
        self.jobs = {}
        self.locations = {}
        self.last_job = None
        self.is_city = False
        self.fields = {}
        self.field = ""
        self.field_depth = 0

    def handle_starttag(self, tag, attrs):
        props = dict(attrs)
        if self.slug == "kaspi" and self.current and tag == "div":
            if self.field_depth:
                self.field_depth += 1
            else:
                classes = (props.get("class") or "").split()
                field = next(
                    (
                        name
                        for name, css in (
                            ("title", "vacancy__title"),
                            ("city", "vacancy__short__cities"),
                            ("summary", "vacancy__desc"),
                        )
                        if css in classes
                    ),
                    "",
                )
                if field:
                    self.field = field
                    self.field_depth = 1
                    self.fields[field] = []
        if tag != "a":
            return
        href = props.get("href")
        self.current = None
        self.is_city = False
        if not href:
            return
        url = urlsplit(urljoin(self.index_url, href))
        if url.scheme != "https" or url.netloc != urlsplit(self.index_url).netloc:
            return
        if self.slug == "tbc":
            query = parse_qs(url.query)
            identifier = query.get("id", [""])[0]
            if url.path == "/en/" and query.get("view") == ["jobs"] and identifier.isdigit():
                self.current = url._replace(
                    query=f"view=jobs&id={identifier}", fragment=""
                ).geturl()
        elif (
            self.slug == "yandex" and self.last_job and url.path.startswith("/jobs/vacancies/city_")
        ):
            self.current = url.geturl()
            self.is_city = True
        elif re.fullmatch(PATHS[self.slug], url.path):
            self.current = url._replace(query="", fragment="").geturl()
        self.text = []
        self.fields = {}
        self.field_depth = 0

    def handle_data(self, data):
        if self.current:
            self.text.append(data)
            if self.field_depth:
                self.fields[self.field].append(data)

    def handle_endtag(self, tag):
        if tag == "div" and self.field_depth:
            self.field_depth -= 1
        if tag == "a" and self.current:
            title = " ".join(" ".join(self.fields.get("title") or self.text).split())
            if title:
                if self.is_city:
                    self.locations.setdefault(self.last_job, []).append(title)
                else:
                    city = " ".join(" ".join(self.fields.get("city", [])).split())
                    summary = " ".join(" ".join(self.fields.get("summary", [])).split())
                    self.jobs.setdefault(self.current, (title, summary))
                    if city:
                        self.locations[self.current] = [city]
                    self.last_job = self.current
            self.current = None


def vacancy_body(page):
    region = re.search(r"<main\b[^>]*>(.*?)</main>", page, re.I | re.S)
    body = region.group(1) if region else page
    return re.sub(r"<(script|style|noscript)\b[^>]*>.*?</\1>", " ", body, flags=re.I | re.S)


def fetch_regional(slug, job_factory, get_text, title_ok, strip_html):
    country, index_url = SOURCES[slug]
    parser = VacancyLinks(slug, index_url)
    parser.feed(get_text(index_url, timeout=15, retries=2))
    jobs = []
    missing = 0
    for url, (title, summary) in parser.jobs.items():
        locations = parser.locations.get(url, [])
        if slug != "yandex":
            locations = [*locations, country]
        location = ", ".join(dict.fromkeys(locations))
        job = job_factory(slug, title, location, url, "regional", description=summary)
        if title_ok(title):
            try:
                body = get_text(url, timeout=10, retries=1)
            except OSError:
                missing += 1
            else:
                job.description = strip_html(vacancy_body(body)) or summary
        jobs.append(job)
    if missing:
        print(f"  ! {slug}: не загружены подробности {missing} вакансий", file=sys.stderr)
    return jobs
