import json
import unittest
from pathlib import Path
from unittest.mock import patch

from app.services.jobs.vacpar import core as j

ROOT = Path(__file__).parent
FIXTURES = ROOT / "fixtures"


def read_json(name):
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


def read_text(name):
    return (FIXTURES / name).read_text(encoding="utf-8")


class SalarySourceTests(unittest.TestCase):
    def test_ashby_preserves_tier_currency_context_and_hidden_display_flag(self):
        jobs = j.parse_ashby("n8n", read_json("ashby_compensation.json"))
        role = next(x for x in jobs if x.title == "Technical Account Manager (Remote Europe)")
        self.assertEqual(len(role.compensation), 5)
        self.assertEqual({x["currency"] for x in role.compensation}, {"EUR", "GBP"})
        self.assertTrue(any("United Kingdom" in x["context"] for x in role.compensation))
        self.assertTrue(
            all(x["period"] == "year" and x["kind"] == "salary" for x in role.compensation)
        )
        self.assertFalse(any(x["kind"] == "total" for x in role.compensation))
        hidden = next(x for x in jobs if x.title == "Senior Solutions Engineer (Remote Europe)")
        self.assertEqual(hidden.compensation, [])

    def test_ashby_does_not_surface_hidden_structured_values_or_zero_equity(self):
        data = {
            "jobs": [
                {
                    "title": "Engineer",
                    "location": "Berlin",
                    "jobUrl": "https://jobs.ashbyhq.com/x/1",
                    "shouldDisplayCompensationOnJobPostings": False,
                    "compensation": {
                        "compensationTierSummary": "$100K–$150K",
                        "compensationTiers": [
                            {
                                "title": "US",
                                "tierSummary": "$100K–$150K",
                                "components": [
                                    {
                                        "compensationType": "Salary",
                                        "interval": "1 YEAR",
                                        "currencyCode": "USD",
                                        "minValue": 100000,
                                        "maxValue": 150000,
                                    },
                                    {
                                        "compensationType": "EquityPercentage",
                                        "interval": "NONE",
                                        "currencyCode": None,
                                        "minValue": 0,
                                        "maxValue": 0,
                                    },
                                ],
                            }
                        ],
                    },
                }
            ]
        }
        job = j.parse_ashby("x", data)[0]
        self.assertEqual(job.compensation, [])

    def test_ashby_uses_salary_summary_components_when_no_tiers_exist(self):
        data = {
            "jobs": [
                {
                    "title": "Engineer",
                    "jobUrl": "https://jobs.ashbyhq.com/x/2",
                    "location": "Berlin",
                    "compensation": {
                        "compensationTiers": [],
                        "summaryComponents": [
                            {
                                "compensationType": "Salary",
                                "interval": "1 MONTH",
                                "currencyCode": "CZK",
                                "minValue": 150000,
                                "maxValue": 300000,
                            },
                            {
                                "compensationType": "EquityPercentage",
                                "interval": "NONE",
                                "currencyCode": None,
                                "minValue": None,
                                "maxValue": None,
                            },
                        ],
                    },
                }
            ]
        }
        item = j.parse_ashby("x", data)[0].compensation[0]
        self.assertEqual(
            (item["currency"], item["period"], item["min"], item["max"]),
            ("CZK", "month", 150000, 300000),
        )

    def test_greenhouse_cents_and_period_are_normalized(self):
        job = j.parse_greenhouse("example", read_json("greenhouse_pay.json"))[0]
        self.assertEqual(len(job.compensation), 1)
        self.assertEqual((job.compensation[0]["min"], job.compensation[0]["max"]), (50000, 75000))
        self.assertEqual(job.compensation[0]["currency"], "USD")
        self.assertEqual(job.compensation[0]["period"], "year")
        self.assertEqual(job.compensation[0]["kind"], "base")

    def test_greenhouse_without_explicit_period_stays_unknown(self):
        row = read_json("greenhouse_pay.json")["jobs"][0]
        row["pay_input_ranges"][0]["title"] = ""
        row["pay_input_ranges"][0]["blurb"] = "Compensation range."
        item = j.parse_greenhouse("example", {"jobs": [row]})[0].compensation[0]
        self.assertEqual(item["period"], "unknown")

    def test_greenhouse_detail_request_enables_pay_transparency(self):
        listing = {
            "jobs": [
                {
                    "id": 123,
                    "title": "Senior Python Engineer",
                    "absolute_url": "https://boards.greenhouse.io/example/jobs/123",
                    "location": {"name": "New York"},
                }
            ]
        }
        detail = {
            "pay_input_ranges": [
                {
                    "min_cents": 5000000,
                    "max_cents": 7500000,
                    "currency_type": "USD",
                    "title": "Salary",
                    "blurb": "Annual salary",
                }
            ],
            "content": "<p>Python</p>",
        }
        with patch.object(j, "get_json", side_effect=[listing, detail]) as get_json:
            job = j.fetch_greenhouse("example")[0]
        self.assertIn("?pay_transparency=true", get_json.call_args_list[1].args[0])
        self.assertEqual(job.compensation[0]["max"], 75000)

    def test_lever_salary_range_schema(self):
        job = j.parse_lever("example", read_json("lever_salary.json"))[0]
        item = job.compensation[0]
        self.assertEqual((item["min"], item["max"]), (150000, 220000))
        self.assertEqual((item["currency"], item["period"]), ("USD", "year"))
        self.assertEqual(item["kind"], "salary")

    def test_text_ranges_require_currency_and_keep_unknown_period(self):
        from app.services.jobs.vacpar.job_details import compensation_from_text

        examples = read_json("salary_texts.json")
        self.assertEqual(
            len(compensation_from_text(examples["false_positive"], "https://jobs.example/1")), 0
        )
        self.assertEqual(
            len(compensation_from_text(examples["equity_only"], "https://jobs.example/2")), 0
        )
        self.assertEqual(
            len(compensation_from_text(examples["yearly_only"], "https://jobs.example/3")), 0
        )
        annual = compensation_from_text(examples["explicit"], "https://jobs.example/4")[0]
        self.assertEqual(
            (annual["min"], annual["max"], annual["period"], annual["kind"]),
            (120000, 150000, "year", "base"),
        )
        monthly = compensation_from_text(examples["monthly"], "https://jobs.example/5")[0]
        self.assertEqual((monthly["currency"], monthly["period"]), ("EUR", "month"))
        self.assertEqual(
            compensation_from_text(examples["salary_unknown_period"], "https://jobs.example/6")[0][
                "period"
            ],
            "unknown",
        )

    def test_text_ranges_reject_bonus_equity_and_scale_shared_k(self):
        from app.services.jobs.vacpar.job_details import compensation_from_text

        self.assertEqual(
            compensation_from_text(
                "Equity grant $10K-$20K; salary competitive.", "https://jobs.example/1"
            ),
            [],
        )
        self.assertEqual(
            compensation_from_text("Annual bonus USD 5000-10000.", "https://jobs.example/2"), []
        )
        item = compensation_from_text("USD 80-100K per year", "https://jobs.example/3")[0]
        self.assertEqual((item["min"], item["max"]), (80000, 100000))

    def test_text_ranges_do_not_treat_benefits_as_salary(self):
        from app.services.jobs.vacpar.job_details import compensation_from_text

        self.assertEqual(
            compensation_from_text(
                "Annual learning budget USD1000–2000.", "https://jobs.example/1"
            ),
            [],
        )
        self.assertEqual(
            compensation_from_text(
                "Relocation reimbursement USD5000–10000.", "https://jobs.example/2"
            ),
            [],
        )
        salary = compensation_from_text(
            "Annual salary USD100000–150000 plus benefits.", "https://jobs.example/3"
        )
        self.assertEqual(len(salary), 1)
        self.assertEqual((salary[0]["min"], salary[0]["max"]), (100000, 150000))

    def test_deel_salary_summary_and_browser_card_salary_are_not_lost(self):
        row = read_json("deel_compensation.json")
        flight = "51:" + json.dumps({"page": {"jobs": [{"attributes": row}]}}) + "\n"
        page = "<script>self.__next_f.push(" + json.dumps([1, flight]) + ")</script>"
        deel = j.parse_deel("deel", page)[0]
        self.assertTrue(deel.compensation)
        browser_page = read_text("browseruse_salary.html")
        browser = j.parse_browseruse("browser-use", browser_page)
        infrastructure = next(x for x in browser if x.title.startswith("Founding Infrastructure"))
        self.assertTrue(any("$200K-$400K" in c["text"] for c in infrastructure.compensation))
        self.assertTrue(all("equity" not in c["text"].lower() for c in infrastructure.compensation))


class MobilityTests(unittest.TestCase):
    def test_conditional_country_scoped_n8n_visa_support(self):
        from app.services.jobs.vacpar.job_details import analyze_mobility

        mobility = analyze_mobility(
            read_text("n8n_visa.txt"), "https://jobs.ashbyhq.com/n8n/example"
        )
        self.assertEqual(mobility["visa"], "conditional")
        self.assertEqual(mobility["work_authorization_required"], "yes")
        self.assertIn("Germany", " ".join(mobility["conditions"]["visa"]))
        self.assertIn("Germany", mobility["evidence"][0]["text"])
        self.assertEqual(mobility["russia_assessment"]["status"], "support_signal")

    def test_negative_lovable_sponsorship_is_not_a_positive_signal(self):
        from app.services.jobs.vacpar.job_details import analyze_mobility

        mobility = analyze_mobility(
            read_text("lovable_visa.txt"), "https://jobs.ashbyhq.com/lovable/example"
        )
        self.assertEqual(mobility["visa"], "no")
        self.assertEqual(mobility["relocation"], "unknown")
        self.assertEqual(mobility["russia_assessment"]["status"], "explicit_barrier")
        self.assertIn("другой способ", mobility["russia_assessment"]["text"])

    def test_relocation_only_and_work_auth_are_independent_axes(self):
        from app.services.jobs.vacpar.job_details import analyze_mobility

        text = "Must be willing to relocate to Berlin. Must already be legally authorized to work in the United States."
        mobility = analyze_mobility(text, "https://jobs.example/role")
        self.assertEqual(mobility["relocation"], "unknown")
        self.assertEqual(mobility["visa"], "unknown")
        self.assertEqual(mobility["work_authorization_required"], "yes")

    def test_conditional_negative_unknown_and_citizenship_signals(self):
        from app.services.jobs.vacpar.job_details import analyze_mobility

        fixtures = dict(line.split(":", 1) for line in read_text("mobility.txt").splitlines())
        conditional = analyze_mobility(fixtures["conditional_visa"], "https://jobs.example/1")
        self.assertEqual(conditional["visa"], "conditional")
        contradiction = analyze_mobility(fixtures["contradictory"], "https://jobs.example/2")
        self.assertEqual(contradiction["visa"], "mixed")
        work_auth = analyze_mobility(fixtures["work_auth"], "https://jobs.example/3")
        self.assertEqual(work_auth["visa"], "no")
        self.assertEqual(work_auth["work_authorization_required"], "yes")
        citizen = analyze_mobility(fixtures["citizenship"], "https://jobs.example/4")
        self.assertEqual(citizen["citizenship_required"], "yes")
        remote = analyze_mobility(fixtures["unknown_remote"], "https://jobs.example/5")
        self.assertEqual(remote["visa"], "unknown")
        self.assertEqual(remote["relocation"], "unknown")
        self.assertEqual(remote["russia_assessment"]["status"], "insufficient_info")
        positive = analyze_mobility(fixtures["positive_visa"], "https://jobs.example/6")
        self.assertEqual(positive["visa"], "yes")

    def test_negation_prevents_substring_positive_and_relocation_is_separate(self):
        from app.services.jobs.vacpar.job_details import analyze_mobility

        for text in ["We do not provide visa sponsorship.", "We cannot provide visa sponsorship."]:
            self.assertEqual(analyze_mobility(text, "https://jobs.example/1")["visa"], "no")
        self.assertEqual(
            analyze_mobility("No relocation assistance is provided.", "https://jobs.example/2")[
                "relocation"
            ],
            "no",
        )
        self.assertEqual(
            analyze_mobility(
                "We are unable to provide relocation support.", "https://jobs.example/3"
            )["relocation"],
            "no",
        )

    def test_merge_preserves_evidence_and_marks_conflicting_conditions_mixed(self):
        from app.services.jobs.vacpar.job_details import merge_mobility

        yes = {
            "relocation": "unknown",
            "visa": "yes",
            "work_authorization_required": "unknown",
            "citizenship_required": "unknown",
            "conditions": {},
            "evidence": [
                {
                    "axis": "visa",
                    "text": "Visa sponsorship available.",
                    "url": "https://jobs.example/one",
                }
            ],
        }
        no = {
            "relocation": "unknown",
            "visa": "no",
            "work_authorization_required": "unknown",
            "citizenship_required": "unknown",
            "conditions": {},
            "evidence": [
                {"axis": "visa", "text": "No visa sponsorship.", "url": "https://jobs.example/two"}
            ],
        }
        merged = merge_mobility(yes, no)
        self.assertEqual(merged["visa"], "mixed")
        self.assertEqual(len(merged["evidence"]), 2)
        unknown = dict(yes, visa="unknown", evidence=[])
        self.assertEqual(merge_mobility(yes, unknown)["visa"], "mixed")


class OutputTests(unittest.TestCase):
    def test_levels_and_h1b_are_honest_external_references(self):
        from app.services.jobs.vacpar.job_details import h1b_search, levels_reference

        supported = levels_reference("stripe", "Python Engineer", ["Stripe"])
        self.assertTrue(supported["supported"])
        self.assertIn("charts_embed.html", supported["url"])
        self.assertIn("не вилка данной вакансии", supported["note"])
        external = levels_reference("lovable", "Python Engineer", ["Stripe"])
        self.assertFalse(external["supported"])
        self.assertIn("google.com/search", external["url"])
        history = h1b_search("Example Inc")
        self.assertIn("google.com/search", history["url"])
        self.assertIn("не равна одобрению", history["note"])


if __name__ == "__main__":
    unittest.main()
