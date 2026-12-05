"""Public job-search data for JPMorgan Chase."""

from urllib.parse import urlencode

JPM_ORIGIN = "https://jpmc.fa.oraclecloud.com"
JPM_SITE = "CX_1001"
JPM_API = JPM_ORIGIN + "/hcmRestApi/resources/latest/recruitingCEJobRequisitions"
JPM_BOARD = JPM_ORIGIN + f"/hcmUI/CandidateExperience/en/sites/{JPM_SITE}"


def fetch_jpmorgan(make_job, get_json, title_ok, strip_html):
    jobs = {}
    for keyword in ("Python", "Backend Engineer", "Data Engineer"):
        finder = f"findReqs;siteNumber={JPM_SITE},keyword={keyword},limit=25,offset=0"
        params = urlencode({"onlyData": "true", "expand": "requisitionList", "finder": finder})
        response = get_json(f"{JPM_API}?{params}", timeout=12, retries=1)
        if not isinstance(response.get("items"), list):
            raise ValueError("JPMorgan: публичный поиск не вернул вакансии")
        for group in response["items"]:
            for item in group["requisitionList"]:
                title = item["Title"]
                job_id = str(item["Id"])
                if not job_id.isdigit() or not title_ok(title):
                    continue
                location = item.get("PrimaryLocation") or ""
                if (
                    item.get("PrimaryLocationCountry") == "US"
                    and "united states" not in location.casefold()
                ):
                    location = ", ".join(filter(None, (location, "United States")))
                description = "\n\n".join(
                    filter(
                        None,
                        (
                            strip_html(item.get(key) or "")
                            for key in (
                                "ShortDescriptionStr",
                                "ExternalQualificationsStr",
                                "ExternalResponsibilitiesStr",
                            )
                        ),
                    )
                )
                url = f"{JPM_BOARD}/job/{job_id}"
                jobs.setdefault(
                    job_id,
                    make_job(
                        "jpmorgan",
                        title,
                        location,
                        url,
                        "uscareers",
                        description=description,
                        posted=(item.get("PostedDate") or "")[:10],
                    ),
                )
    return list(jobs.values())
