import json
import unittest
from unittest.mock import Mock

from app.services.jobs.vacpar.core import Job, strip_html, title_ok
from app.services.jobs.vacpar.regional_employers import (
    Cards,
    fetch_alfa,
    fetch_sber,
    fetch_vng,
    html_jobs,
    job_schema,
)


class EmployerFeedsTests(unittest.TestCase):
    def test_link_parser_uses_title_only_and_rejects_other_hosts(self):
        parser = Cards("https://corporate.example/jobs", r"/job/\d+", "actual-title")
        parser.feed(
            '<a href="/job/3?ref=listing"><div>Team</div><h3 class="actual-title">Backend'
            " <span>Engineer</span></h3><p>Remote</p></a>"
            '<a href="https://other.example/job/7"><h3 class="actual-title">Fake</h3></a>'
        )
        self.assertEqual(
            parser.rows,
            {
                "https://corporate.example/job/3": (
                    "Backend Engineer",
                    "Team Backend Engineer Remote",
                )
            },
        )

    def test_salary_schema_and_archived_mts_role(self):
        data = {
            "@graph": [{"@type": "WebPage"}, {"@type": "JobPosting", "title": "Python Engineer"}]
        }
        self.assertEqual(
            job_schema(f'<script type="application/ld+json">{json.dumps(data)}</script>')["title"],
            "Python Engineer",
        )
        listing = '<a href="/vacancy/8"><div class="vacancy-card__title">Python Developer</div></a>'
        get = Mock(side_effect=[listing, "<main>Вакансия в архиве</main>"])
        self.assertEqual(html_jobs("mts", Job, get, title_ok, strip_html), [])

    def test_sber_search_preserves_direct_link_salary_and_employer(self):
        row = {
            "internalId": 123,
            "title": "Python developer",
            "companyShortName": "PAOSberbank",
            "duties": "Python + Docker",
            "city": "Москва",
            "salary_min": 250000,
        }
        other = dict(row, internalId=456, companyShortName="Other")
        get = Mock(return_value=json.dumps({"data": {"vacancies": [row, other]}}))
        (job,) = fetch_sber(Job, get, strip_html)
        self.assertEqual(job.url, "https://rabota.sber.ru/search/123/")
        self.assertEqual(job.compensation[0]["min"], 250000)
        self.assertIn("Docker", job.description)

    def test_alfa_search_skips_hidden_jobs(self):
        row = {
            "name": "Python Engineer",
            "slug": "/moskva/remote-job/python_123",
            "descriptionText": "FastAPI",
        }
        get = Mock(
            return_value=json.dumps({"items": [row, dict(row, slug="/hidden", isHidden=True)]})
        )
        (job,) = fetch_alfa(Job, get, strip_html)
        self.assertEqual(job.url, "https://job.alfabank.ru/vacancies/moskva/remote-job/python_123")
        self.assertIn("Москва", job.location)

    def test_vng_keeps_jobs_across_pages_and_uses_official_detail_route(self):
        row = {
            "slug": "123-backend",
            "title": "Backend Engineer",
            "location": "HCMC",
            "description": "Python",
        }

        def page(number):
            data = {
                "props": {"pageProps": {"pages": 2, "jobs": [dict(row, slug=f"{number}-backend")]}}
            }
            return f'<script id="__NEXT_DATA__" type="application/json">{json.dumps(data)}</script>'

        get = Mock(side_effect=[page(1), page(2)])
        jobs = fetch_vng(Job, get, strip_html)
        self.assertEqual(len(jobs), 2)
        self.assertTrue(jobs[1].url.endswith("/en/job-search/detail/2-backend"))
        self.assertIn("Vietnam", jobs[1].location)
