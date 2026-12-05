import contextlib
import io
import json
import unittest
import urllib.error
from pathlib import Path
from unittest.mock import patch

from app.services.jobs.vacpar import core as j


class GeographyAndCompanyActivityTests(unittest.TestCase):
    def test_canada_allowlist_and_nonambiguous_overlap(self):
        for place, expected in (
            ("Toronto, Ontario", {"ca"}),
            ("Montréal, Québec", {"ca"}),
            ("Remote - Canada / United States", {"ca", "us", "remote"}),
            ("Vancouver, WA", {"us"}),
            ("Remote - San Francisco, CA", {"us", "remote"}),
            ("Worldwide", {"remote"}),
        ):
            with self.subTest(place=place):
                self.assertEqual(j.classify_region(place), expected)


class WoltSourceTests(unittest.TestCase):
    def test_index_deduplicates_roles_and_reads_company_location(self):
        card = (
            '<a href="/en/jobs/1/123"><h3>Backend <span>Engineer</span></h3>'
            "<p>Engineering</p><p>Full-time</p><p>Helsinki, Finland</p></a>"
        )
        self.assertEqual(
            j.parse_wolt_index(card + card),
            [
                {
                    "href": "/en/jobs/1/123",
                    "title": "Backend Engineer",
                    "location": "Helsinki, Finland",
                    "department": "Engineering",
                }
            ],
        )

    def test_details_read_structured_location_and_full_description(self):
        posting = {
            "@type": "JobPosting",
            "title": "Senior Software Engineer",
            "datePosted": "2026-11-29",
            "jobLocation": {"address": [{"addressCountry": "Berlin, Germany"}]},
            "description": "<p>Backend experience in Python and visa sponsorship.</p>",
        }
        page = '<script type="application/ld+json">' + json.dumps(posting) + "</script>"
        detail = j.parse_wolt_job_detail(page)
        self.assertEqual(detail["location"], "Berlin, Germany")
        self.assertEqual(detail["posted"], "2026-11-29")
        self.assertIn("visa sponsorship", detail["description"])


class RetryTests(unittest.TestCase):
    def check_retry(self, header, minimum):
        error = urllib.error.HTTPError(
            "https://example.com/jobs",
            429,
            "limited",
            {"Retry-After": header} if header else {},
            None,
        )
        response = contextlib.nullcontext(io.BytesIO(b'{"jobs": [1]}'))
        waits = []
        with (
            patch.object(j.urllib.request, "urlopen", side_effect=[error, response]),
            patch.object(j.time, "sleep", side_effect=waits.append),
        ):
            self.assertEqual(j.get_json("https://example.com/jobs"), {"jobs": [1]})
        self.assertGreaterEqual(sum(waits), minimum)

    def test_retry_after_seconds(self):
        self.check_retry("37", 37)

    def test_retry_after_date(self):
        with patch.object(j.time, "time", return_value=0):
            self.check_retry("Thu, 01 Jan 1970 00:00:40 GMT", 40)

    def test_rate_limit_without_header_waits_longer(self):
        self.check_retry(None, 10)

    def test_invalid_retry_after_falls_back(self):
        self.check_retry("invalid", 10)

    def test_404_is_not_retried(self):
        error = urllib.error.HTTPError("https://example.com/jobs", 404, "missing", {}, None)
        with (
            patch.object(j.urllib.request, "urlopen", side_effect=error) as request,
            patch.object(j.time, "sleep") as sleep,
        ):
            with self.assertRaises(urllib.error.HTTPError):
                j.get_json("https://example.com/jobs")
        self.assertEqual(request.call_count, 1)
        sleep.assert_not_called()

    def test_greenhouse_pauses_after_timeouts_and_reopens(self):
        url = "https://boards-api.greenhouse.io/v1/boards/example/jobs"
        clock = [1000.0]
        with (
            patch.object(j, "GREENHOUSE_BACKOFF", j.GreenhouseBackoff()),
            patch.object(j.time, "monotonic", side_effect=lambda: clock[0]),
            patch.object(j, "read_response", side_effect=TimeoutError("read timed out")) as request,
        ):
            for _ in range(j.GREENHOUSE_TIMEOUT_LIMIT - 1):
                with self.assertRaises(TimeoutError):
                    j.get_text(url, retries=1)
            for _ in range(8):
                with self.assertRaises(j.GreenhouseUnavailable):
                    j.get_text(url, retries=1)
            self.assertEqual(request.call_count, j.GREENHOUSE_TIMEOUT_LIMIT)
            self.assertTrue(all(call.args[1] == 12 for call in request.call_args_list))
            request.side_effect = None
            request.return_value = "{}"
            self.assertEqual(j.get_text("https://example.test/jobs", retries=1), "{}")
            with self.assertRaises(j.GreenhouseUnavailable):
                j.get_text(url, retries=1)
            clock[0] += j.GREENHOUSE_PAUSE_SECONDS
            self.assertEqual(j.get_text(url, retries=1), "{}")

    def test_greenhouse_does_not_hold_worker_for_long_retry_after(self):
        url = "https://boards-api.greenhouse.io/v1/boards/example/jobs"
        error = urllib.error.HTTPError(url, 429, "limited", {"Retry-After": "120"}, None)
        with (
            patch.object(j, "GREENHOUSE_BACKOFF", j.GreenhouseBackoff()),
            patch.object(j, "read_response", side_effect=error) as request,
            patch.object(j.time, "sleep") as sleep,
        ):
            with self.assertRaises(urllib.error.HTTPError):
                j.get_text(url)
        self.assertEqual(request.call_count, 1)
        sleep.assert_not_called()

    def test_greenhouse_detail_outage_is_reported_as_source_error(self):
        job = {
            "id": 123,
            "title": "Python Engineer",
            "absolute_url": "https://example.test/123",
            "location": {"name": "Remote"},
        }
        errors = [{"jobs": [job]}, j.GreenhouseUnavailable("paused")]
        with patch.object(j, "get_json", side_effect=errors):
            with self.assertRaises(j.GreenhouseUnavailable):
                j.fetch_greenhouse("example")


class DiagnosticTests(unittest.TestCase):
    def test_probe_keeps_timeout_diagnostics(self):
        errors = []
        with patch.dict(
            j.FETCHERS,
            {p: lambda slug: (_ for _ in ()).throw(TimeoutError("slow")) for p in j.FETCHERS},
            clear=True,
        ):
            self.assertIsNone(j.probe_other_platforms("lever", "missing", errors))
        self.assertTrue(any("TimeoutError" in e for e in errors))


class DeelTests(unittest.TestCase):
    def test_reads_next_flight_jobs_and_skips_unlisted(self):
        jobs = [
            {
                "attributes": {
                    "title": "Senior Python Engineer",
                    "is_listed": True,
                    "all_locations": ["Poland", "Spain"],
                    "location_name": "Poland",
                    "external_link": "https://jobs.deel.com/deel/job-details/123/application",
                    "ashby_published_date": "2026-11-29T10:00:00Z",
                    "full_job_description": "<p>Python and PostgreSQL</p>",
                }
            },
            {"attributes": {"title": "Hidden", "is_listed": False}},
        ]
        flight = "51:" + json.dumps({"page": {"jobs": jobs}}) + "\n"
        page = "<script>self.__next_f.push(" + json.dumps([1, flight]) + ")</script>"
        parsed = j.parse_deel("deel", page)
        self.assertEqual(len(parsed), 1)
        self.assertEqual(parsed[0].location, "Poland, Spain")
        self.assertEqual(parsed[0].description, "Python and PostgreSQL")
        self.assertEqual(parsed[0].posted, "2026-11-29")

    def test_changed_deel_markup_is_an_error_not_zero_jobs(self):
        with self.assertRaises(ValueError):
            j.parse_deel("deel", "<html>new website</html>")


class CompanySourceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.root = Path(__file__).parent

    def read(self, name):
        return (self.root / name).read_text(encoding="utf-8")

    def read_fixture(self, name):
        return (self.root / "fixtures" / name).read_text(encoding="utf-8")

    def test_pydantic_parses_remote_open_roles_and_unique_urls(self):
        jobs = j.parse_pydantic("pydantic", self.read_fixture("pydantic.html"))
        self.assertEqual(len(jobs), 2)
        remote = next(x for x in jobs if x.title == "Agent Infrastructure Engineer")
        self.assertTrue(remote.remote)
        self.assertEqual(remote.location, "Fully remote")
        office = next(x for x in jobs if x.title == "Office Engineer")
        self.assertFalse(office.remote)
        self.assertEqual(office.location, "")
        self.assertTrue(all(x.url.startswith("https://pydantic.dev/jobs/") for x in jobs))
        self.assertEqual(len({x.url for x in jobs}), len(jobs))

    def test_pydantic_changed_format_is_error(self):
        with self.assertRaises(ValueError):
            j.parse_pydantic("pydantic", "<html>changed</html>")

    def test_browser_use_parses_roles_with_individual_apply_links_and_location(self):
        jobs = j.parse_browseruse("browser-use", self.read_fixture("browseruse.html"))
        self.assertEqual(
            {x.title for x in jobs},
            {
                "Browser God",
                "Vibe Coder",
                "Founding Forward-Deployed Engineer",
                "Founding Infrastructure Engineer (Infra God)",
            },
        )
        self.assertTrue(all("San Francisco" in x.location for x in jobs))
        self.assertEqual(len({x.url for x in jobs}), 4)
        self.assertTrue(any("Talk to customers" in x.description for x in jobs))

    def test_browser_use_changed_format_is_error(self):
        with self.assertRaises(ValueError):
            j.parse_browseruse("browser-use", "<html>changed</html>")

    def test_plata_parses_live_api_jobs_and_remote_metadata(self):
        jobs = j.parse_plata("plata", json.loads(self.read_fixture("plata_jobs.json")))
        self.assertEqual(len(jobs), 2)
        ai = next(x for x in jobs if x.title == "Applied AI Engineer")
        self.assertTrue(ai.remote)
        self.assertEqual(ai.workplace, "remote")
        self.assertEqual(ai.location, "Worldwide")
        self.assertIn("https://plata.careers/vacancy/details?id=", ai.url)
        self.assertIn("AI", ai.description)
        office = next(x for x in jobs if x.title == "2LoD Credit Risk Lead")
        self.assertFalse(office.remote)
        self.assertEqual(office.workplace, "hybrid")

    def test_ashby_and_lever_preserve_explicit_workplace_types(self):
        ashby = j.parse_ashby(
            "example", {"jobs": [{"title": "Engineer", "workplaceType": "OnSite"}]}
        )
        lever = j.parse_lever("example", [{"text": "Engineer", "workplaceType": "hybrid"}])
        self.assertEqual(ashby[0].workplace, "onsite")
        self.assertEqual(lever[0].workplace, "hybrid")

    def test_plata_loading_placeholder_and_changed_api_format_error(self):
        with self.assertRaises(ValueError):
            j.parse_plata("plata", self.read_fixture("plata_loading.html"))
        with self.assertRaises(ValueError):
            j.parse_plata("plata", {"items": []})

    def test_revolut_parses_positions_from_official_saved_html(self):
        jobs = j.parse_revolut("revolut", self.read_fixture("revolut_positions.html"))
        self.assertEqual(len(jobs), 2)
        self.assertTrue(any(x.title == "Software Engineer (Python)" for x in jobs))
        sample = next(x for x in jobs if x.title == "Software Engineer (Python)")
        self.assertIn("Poland", sample.location)
        self.assertTrue(sample.remote)
        self.assertTrue(sample.url.startswith("https://www.revolut.com/careers/apply/"))
        self.assertEqual(len({x.url for x in jobs}), len(jobs))

    def test_revolut_format_change_raises(self):
        with self.assertRaises(ValueError):
            j.parse_revolut("revolut", "<html>changed</html>")

    def test_pydantic_description_uses_main_content_only(self):
        page = "<nav>Navigation Python</nav><main><article>Role Python and FastAPI</article></main><footer>Footer Python</footer>"
        self.assertEqual(j._main_text(page), "Role Python and FastAPI")


class WorkdaySchedulingTests(unittest.TestCase):
    def test_queries_overlap_and_the_same_posting_is_loaded_once(self):
        import threading

        overlap = threading.Barrier(2)
        detail_calls = []
        posting = {
            "externalPath": "/job/remote/Python_1",
            "title": "Python Engineer",
            "locationsText": "Remote",
        }

        def opening(request, **kwargs):
            query = json.loads(request.data)["searchText"]
            if query in ("Software Engineer", "Python"):
                overlap.wait(timeout=1)
            return io.BytesIO(json.dumps({"total": 1, "jobPostings": [posting]}).encode())

        def details(url, **kwargs):
            detail_calls.append(url)
            return {"jobPostingInfo": {"jobDescription": "<p>Python and Docker</p>"}}

        with (
            patch.object(j.urllib.request, "urlopen", side_effect=opening),
            patch.object(j, "get_json", side_effect=details),
        ):
            jobs = j.fetch_workday("workday")

        self.assertEqual([job.description for job in jobs], ["Python and Docker"])
        self.assertEqual(len(detail_calls), 1)


if __name__ == "__main__":
    unittest.main()
