import unittest

from app.services.jobs.vacpar import core as j


class RoleProfileTests(unittest.TestCase):
    def test_detail_gate_includes_backend_api_framework_and_platform_titles(self):
        for title in (
            "FastAPI Engineer",
            "Django Developer",
            "API Integrations Engineer",
            "MLOps Developer Tools Engineer",
            "Platform Automation Engineer",
        ):
            with self.subTest(title=title):
                self.assertTrue(j.title_ok(title))

    def test_python_responsibility_counts_but_optional_python_does_not(self):
        required = j.Job(
            "x",
            "Software Engineer",
            "Remote",
            "u1",
            "test",
            "Build backend services in Python; Python is required.",
        )
        optional = j.Job(
            "x",
            "Software Engineer",
            "Remote",
            "u2",
            "test",
            "Build services in Java. Python is a nice to have.",
        )
        plus = j.Job(
            "x",
            "Software Engineer",
            "Remote",
            "u4",
            "test",
            "Build services in Java. Python is a plus.",
        )
        responsibility = j.Job(
            "x",
            "Software Engineer",
            "Remote",
            "u3",
            "test",
            "Experience with Python is required to maintain backend services.",
        )
        self.assertEqual(j.classify_role(required)[0], "backend")
        self.assertEqual(j.classify_role(optional)[0], "")
        self.assertEqual(j.classify_role(plus)[0], "")
        self.assertEqual(j.classify_role(responsibility)[0], "backend")
        j.score_job(required)
        j.score_job(optional)
        self.assertIn("Python", required.matched)
        self.assertNotIn("Python", optional.matched)

    def test_role_tracks_return_compact_evidence(self):
        job = j.Job(
            "x",
            "MLOps Developer Tools Engineer",
            "Remote",
            "u",
            "test",
            "Build automation and platform tooling for model deployment.",
        )
        group, evidence = j.classify_role(job)
        self.assertEqual(group, "platform")
        self.assertTrue(evidence)
        self.assertTrue(all(isinstance(item, str) for item in evidence))

    def test_framework_titles_clear_default_score_and_primary_stack_is_respected(self):
        def make(title, description=""):
            return j.Job("x", title, "Toronto", "https://x", "test", description)

        django = make("Django Developer")
        fastapi = make("FastAPI Developer")
        both = make(
            "Backend Engineer (Python and Golang)", "Build and maintain APIs in Python and Go."
        )
        java = make("Backend Developer (Java)", "Our primary language is Java. Python is optional.")
        for job in (django, fastapi, both):
            with self.subTest(title=job.title):
                self.assertTrue(j.select_jobs([job]))
                self.assertEqual(job.role_group, "backend")
        self.assertEqual(j.select_jobs([java]), [])

    def test_relevant_russian_and_integration_descriptions_and_false_positives(self):
        descriptions = [
            (
                "Инженер интеграций",
                "Разработка интеграций и API на Python. Опыт FastAPI и PostgreSQL.",
            ),
            ("Integration Engineer", "Build integrations with external APIs in Python."),
            (
                "Developer Productivity Engineer",
                "Develop self-service developer tooling in Python.",
            ),
        ]
        for title, description in descriptions:
            with self.subTest(title=title):
                self.assertTrue(j.title_ok(title, description))
                role, evidence = j.classify_role(
                    j.Job("x", title, "Москва", "https://x", "test", description)
                )
                self.assertIn(role, {"backend", "platform"})
                self.assertTrue(evidence)
        self.assertFalse(j.title_ok("AQA Automation Engineer (Python)"))
        self.assertTrue(j.title_ok("Senior Internal Tools Software Engineer"))

    def test_old_rows_backfill_role_fields_without_network(self):
        row = {
            "c": "x",
            "t": "Applied AI Engineer",
            "l": "Remote",
            "u": "u",
            "src": "test",
            "desc": "Build LLM applications with Python and RAG.",
        }
        job = j.job_from_row(row)
        self.assertEqual(job.role_group, "applied-ai")
        self.assertTrue(job.role_evidence)
        self.assertEqual(j.report_row(job)["role_group"], "applied-ai")

    def test_generic_software_engineer_default_remains_eligible(self):
        self.assertTrue(j.title_ok("Software Engineer"))
        self.assertEqual(j.classify_role(j.Job("x", "Software Engineer", "", "u", "test"))[0], "")

    def test_data_and_applied_ai_tracks_need_matching_description_evidence(self):
        data = j.Job("x", "Data Engineer", "", "u1", "test", "Build ETL pipelines in Airflow.")
        ai = j.Job("x", "Applied AI Engineer", "", "u2", "test", "Build RAG and LLM applications.")
        generic_ai = j.Job(
            "x", "Applied AI Engineer", "", "u3", "test", "Manage customer accounts."
        )
        self.assertEqual(j.classify_role(data)[0], "data")
        self.assertEqual(j.classify_role(ai)[0], "applied-ai")
        self.assertEqual(j.classify_role(generic_ai)[0], "")


if __name__ == "__main__":
    unittest.main()
