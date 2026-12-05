import unittest
from unittest.mock import patch

from app.services.jobs.vacpar import core as jobhunter
from app.services.jobs.vacpar import goldman_sachs


class GeographyRegressionTests(unittest.TestCase):
    def test_explicit_cambridge_massachusetts_is_us_only(self):
        self.assertEqual(jobhunter.classify_region("Cambridge, US, Massachusetts"), {"us"})

    def test_explicit_dublin_california_is_us_only(self):
        self.assertEqual(jobhunter.classify_region("US-CA-Dublin, United States"), {"us"})

    def test_real_us_and_europe_locations_keep_both_regions(self):
        self.assertEqual(
            jobhunter.classify_region("Cambridge, US, Massachusetts; Dublin, Ireland"), {"us", "eu"}
        )

    def test_full_state_name_identifies_us(self):
        for location in ("Cambridge, Massachusetts", "Dublin, California"):
            with self.subTest(location=location):
                self.assertEqual(jobhunter.classify_region(location), {"us"})

    def test_slash_and_explicit_european_country_keep_both_regions(self):
        self.assertEqual(jobhunter.classify_region("Cambridge, MA / London, UK"), {"us", "eu"})
        self.assertEqual(jobhunter.classify_region("Dublin, CA and Netherlands"), {"us", "eu"})
        self.assertEqual(
            jobhunter.classify_region("Seattle, United States, Toronto, Vancouver, Dublin"),
            {"us", "ca", "eu"},
        )

    def test_goldman_keeps_every_location_and_deduplicates(self):
        row = {
            "roleId": "12345_software",
            "jobTitle": "Software Engineer",
            "locations": [
                {"primary": True, "city": "Bengaluru", "country": "India"},
                {"city": "New York", "state": "NY", "country": "United States"},
                {"city": "Bengaluru", "country": "India"},
            ],
        }
        with patch.object(goldman_sachs, "_post_search", return_value={"items": [row]}):
            jobs = goldman_sachs.fetch(lambda *args, **kwargs: args, lambda _: True)
        self.assertEqual(jobs[0][2], "Bengaluru, India; New York, NY, United States")
        with patch.object(
            goldman_sachs,
            "_post_search",
            return_value={"items": [dict(row, jobTitle="Senior Python Software Engineer")]},
        ):
            jobs = goldman_sachs.fetch(jobhunter.Job, jobhunter.title_ok)
        self.assertEqual(len(jobhunter.select_jobs(jobs, {"us"})), 1)

    def test_goldman_missing_locations_remain_unknown_as_empty(self):
        row = {"roleId": "12345", "jobTitle": "Software Engineer", "locations": []}
        with patch.object(goldman_sachs, "_post_search", return_value={"items": [row]}):
            jobs = goldman_sachs.fetch(lambda *args, **kwargs: args, lambda _: True)
        self.assertEqual(jobs[0][2], "")


if __name__ == "__main__":
    unittest.main()
