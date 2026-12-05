import json
import unittest
from pathlib import Path
from unittest.mock import Mock

from app.services.jobs.vacpar import core as app
from app.services.jobs.vacpar import us_career_sites as sites


class USCareerSitesTests(unittest.TestCase):
    def test_costco_only_follows_its_official_job_urls(self):
        page = """<a href="viewRequisition?cws=41&amp;org=COSTCO&amp;rid=17">Senior Python Engineer</a>
        <a href="viewRequisition?cws=41&amp;org=COSTCO&amp;rid=17">View</a>
        <a href="https://elsewhere.test/viewRequisition?org=COSTCO&amp;rid=18">Senior Python Engineer</a>"""
        detail = "<p>Location Issaquah, WA</p><p>Order Number 17</p><p>Python FastAPI backend</p>"
        get = Mock(side_effect=[page, detail])
        jobs = sites.fetch_costco(app.Job, get, app.title_ok, app.strip_html)
        self.assertEqual(len(jobs), 1)
        self.assertEqual(jobs[0].location, "Issaquah, WA")
        self.assertIn("Python FastAPI", jobs[0].description)

    def test_phenom_reuses_structured_location_and_deduplicates(self):
        job = {
            "title": "Senior Python Engineer",
            "jobSeqNo": "US123",
            "descriptionTeaser": "Python FastAPI",
            "applyUrl": "https://usbank.wd1.myworkdayjobs.com/job/123/apply",
            "multi_location": ["Hopkins, MN, United States", "Remote, United States"],
        }
        payload = {"eagerLoadRefineSearch": {"data": {"jobs": [job]}}}
        get = Mock(return_value="<script>phApp.ddo = " + json.dumps(payload) + ";</script>")
        jobs = sites.fetch_phenom("usbank", app.Job, get, app.title_ok, app.strip_html)
        self.assertEqual(len(jobs), 1)
        self.assertEqual(jobs[0].apply_url, job["applyUrl"])
        self.assertTrue(jobs[0].remote)
        self.assertIn("Hopkins", jobs[0].location)

    def test_amazon_emits_one_job_for_overlapping_queries(self):
        row = {
            "title": "Senior Python Engineer",
            "job_path": "/en/jobs/123/senior-python-engineer",
            "description": "Distributed systems",
            "basic_qualifications": "<li>Python</li>",
            "location": "Seattle, WA, United States",
        }
        get = Mock(return_value={"jobs": [row]})
        jobs = sites.fetch_amazon(app.Job, get, app.strip_html)
        self.assertEqual(len(jobs), 1)
        self.assertIn("Python", jobs[0].description)

    def test_all_twenty_employers_have_registered_sources(self):
        # Каталог источников InterviewBox (app/services/jobs/data/sources.json)
        groups = {"Ритейл США", "Банки США", "Финтех США"}
        sources = json.loads((Path(app.HERE).parent / "data" / "sources.json").read_text())
        roster = [row for row in sources if row["catalog"] in groups]
        self.assertEqual(len({row["slug"] for row in roster}), 20)
        self.assertTrue(all(row["platform"] in app.FETCHERS and row["enabled"] for row in roster))
        workday = json.loads((Path(app.HERE) / "workday_sources.json").read_text())
        self.assertTrue(
            all(row["slug"] in workday for row in roster if row["platform"] == "workday")
        )

    def test_greenhouse_html_fallback_reads_public_posting(self):
        item = {"id": 123, "title": "Senior Python Engineer", "location": "Remote, United States"}
        board = {"jobPosts": {"page": 1, "total_pages": 1, "data": [item]}}
        detail = {"jobPost": {"content": "<p>Python FastAPI</p>"}}

        def document(route):
            return "window.__remixContext = " + json.dumps(
                {"state": {"loaderData": {"route": route}}}
            )

        get = Mock(side_effect=[document(board), document(detail)])
        jobs = sites.fetch_greenhouse_board("affirm", app.Job, get, app.title_ok, app.strip_html)
        self.assertEqual(len(jobs), 1)
        self.assertEqual(jobs[0].url, "https://job-boards.greenhouse.io/affirm/jobs/123")
        self.assertIn("Python FastAPI", jobs[0].description)
