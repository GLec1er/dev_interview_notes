"""Goldman Sachs public role search adapter (unauthenticated GraphQL)."""

from __future__ import annotations

import json
import urllib.request

API = "https://api-higher.gs.com/gateway/api/v1/graphql"
QUERY = """query GetRoles($searchQueryInput: RoleSearchQueryInput!) {
  roleSearch(searchQueryInput: $searchQueryInput) {
    totalCount
    items {
      roleId corporateTitle jobTitle jobFunction
      locations { primary state country city }
      status externalSource { sourceId }
    }
  }
}"""
PAGE_SIZE = 20
MAX_PAGES = 5


def _post_search(page_number):
    body = json.dumps(
        {
            "query": QUERY,
            "variables": {
                "searchQueryInput": {
                    "page": {"pageSize": PAGE_SIZE, "pageNumber": page_number},
                    "sort": {"sortStrategy": "RELEVANCE", "sortOrder": "DESC"},
                    "filters": [],
                    "experiences": ["EARLY_CAREER", "PROFESSIONAL"],
                    "searchTerm": "software engineer",
                }
            },
        }
    ).encode("utf-8")
    request = urllib.request.Request(
        API,
        data=body,
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "Origin": "https://higher.gs.com",
            "Referer": "https://higher.gs.com/results?keyword=software%20engineer",
            "User-Agent": "Mozilla/5.0 (compatible; VacPar/1.0)",
        },
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=15) as response:
        payload = json.loads(response.read().decode("utf-8"))
    if payload.get("errors"):
        raise ValueError("Goldman Sachs GraphQL returned errors")
    result = payload.get("data", {}).get("roleSearch")
    if not isinstance(result, dict) or not isinstance(result.get("items"), list):
        raise ValueError("Goldman Sachs GraphQL response shape changed")
    return result


def fetch(make_job, title_ok):
    """Return up to 100 relevant public roles; API calls are bounded and unauthenticated."""
    jobs = {}
    for page_number in range(MAX_PAGES):
        result = _post_search(page_number)
        rows = result["items"]
        for row in rows:
            title = (row.get("jobTitle") or "").strip()
            role_id = str(row.get("roleId") or "").split("_", 1)[0]
            if not role_id.isdigit() or not title or not title_ok(title):
                continue
            locations = row.get("locations") or []
            location_parts = []
            # Keep the primary location first in the report, as on the job board.
            for loc in sorted(locations, key=lambda loc: not loc.get("primary")):
                part = ", ".join(
                    str(loc.get(k) or "").strip()
                    for k in ("city", "state", "country")
                    if loc.get(k)
                )
                if part and part not in location_parts:
                    location_parts.append(part)
            location = "; ".join(location_parts)
            url = "https://higher.gs.com/roles/" + role_id
            jobs.setdefault(
                role_id, make_job("goldmansachs", title, location, url, "uscareers", apply_url=url)
            )
        if len(rows) < PAGE_SIZE:
            break
    return list(jobs.values())
