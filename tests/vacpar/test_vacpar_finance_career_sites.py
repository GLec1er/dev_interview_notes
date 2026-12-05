import unittest
from unittest.mock import Mock

from app.services.jobs.vacpar import bank_of_america, finance_career_sites
from app.services.jobs.vacpar import core as app


class FinanceCareerSitesTests(unittest.TestCase):
    def test_jpmorgan_uses_official_listing_and_deduplicates_queries(self):
        posting = {
            "Id": "123",
            "Title": "Senior Python Engineer",
            "PrimaryLocation": "New York, NY",
            "PrimaryLocationCountry": "US",
            "PostedDate": "2026-12-01",
            "ExternalQualificationsStr": "<p>Python FastAPI</p>",
        }
        get = Mock(return_value={"items": [{"requisitionList": [posting]}]})
        jobs = finance_career_sites.fetch_jpmorgan(app.Job, get, app.title_ok, app.strip_html)
        self.assertEqual(len(jobs), 1)
        self.assertTrue(jobs[0].url.endswith("/CX_1001/job/123"))
        self.assertIn("United States", jobs[0].location)
        self.assertIn("FastAPI", jobs[0].description)

    def test_bank_of_america_reads_official_links_and_description(self):
        html = """<section><div class="job-search-tile">
        <a href="/en-us/job-detail/123/python-engineer">Senior Python Engineer</a>
        <span>Location Jersey City, NJ</span><span>Posted 12/01/2026</span></div></section>"""
        detail = """<div class="job-description-body__internal job__external"><p>Python FastAPI</p></div>
        <div class="job-description-body__video-wrapper"></div>"""
        result = bank_of_america.fetch(
            app.Job, Mock(side_effect=[html, detail]), app.title_ok, app.strip_html
        )
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0].posted, "2026-12-01")
        self.assertIn("FastAPI", result[0].description)
