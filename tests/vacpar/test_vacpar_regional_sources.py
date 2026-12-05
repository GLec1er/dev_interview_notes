import unittest
from unittest.mock import patch

from app.services.jobs.vacpar import core as j
from app.services.jobs.vacpar.regional_sources import SOURCES, fetch_regional


class RegionalTests(unittest.TestCase):
    def test_location_tags(self):
        examples = {
            "Москва, удалённо": {"ru", "cis", "remote"},
            "Tbilisi, Georgia": {"ge", "cis"},
            "Atlanta, Georgia, United States": {"us"},
            "Алматы": {"kz", "cis"},
            "Никосия": {"cy", "eu"},
            "Ho Chi Minh, Việt Nam": {"vn"},
            "Toronto; Tbilisi; Limassol": {"ca", "ge", "cis", "cy", "eu"},
        }
        for location, expected in examples.items():
            with self.subTest(location=location):
                self.assertEqual(j.classify_region(location), expected)

    def test_yandex_enriches_same_host_vacancy_and_uses_city_from_index(self):
        listing = (
            '<a href="/jobs/vacancies/position-123?from=site">Backend Engineer</a>'
            '<a href="/jobs/vacancies/city_moscow">Москва</a>'
            '<a href="https://other.example/jobs/vacancies/position-123">Fake</a>'
            '<a href="/jobs/vacancies/marketing-789">Marketing Lead</a>'
        )
        calls = []

        def get_text(url, **_):
            calls.append(url)
            return (
                listing
                if url == SOURCES["yandex"][1]
                else "<main><p>Python</p><script>ignore</script></main>"
            )

        actual = fetch_regional("yandex", j.Job, get_text, j.title_ok, j.strip_html)
        self.assertEqual(len(calls), 2)
        self.assertEqual(actual[0].company, "yandex")
        self.assertEqual(actual[0].location, "Москва")
        self.assertEqual(actual[0].description, "Python")

    def test_public_vietnam_details_and_format(self):
        index = {
            "totalFound": 1,
            "content": [
                {
                    "name": "Backend Engineer",
                    "id": "42",
                    "location": {"country": "vn", "hybrid": True},
                }
            ],
        }
        detail = {
            "jobAd": {
                "sections": {
                    "jobDescription": {"text": "<p>Python and FastAPI</p>"},
                    "qualifications": {"text": "Docker"},
                }
            }
        }
        with patch("app.services.jobs.vacpar.core.get_json", side_effect=[index, detail]) as get:
            jobs = j.fetch_smartrecruiters("Grab", "vn")
        self.assertIn("country=vn", get.call_args_list[0].args[0])
        self.assertEqual(jobs[0].location, "Vietnam")
        self.assertEqual(jobs[0].workplace, "hybrid")
        self.assertEqual(jobs[0].description, "Python and FastAPI\nDocker")
