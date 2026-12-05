"""Conservative vacancy compensation and mobility analysis; stdlib only."""

from __future__ import annotations

import re
from decimal import Decimal, InvalidOperation
from urllib.parse import quote, urlencode

RANGE_RE = re.compile(
    r"(?P<left>USD|EUR|GBP|CAD|AUD|NZD|CHF|PLN|CZK|SEK|NOK|DKK|INR|SGD|MXN|BRL|JPY|CNY|\$|€|£|¥)?\s*"
    r"(?P<low>\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*(?P<lk>[kK])?\s*"
    r"(?:–|—|−|-|\bto\b)\s*"
    r"(?P<right>USD|EUR|GBP|CAD|AUD|NZD|CHF|PLN|CZK|SEK|NOK|DKK|INR|SGD|MXN|BRL|JPY|CNY|\$|€|£|¥)?\s*"
    r"(?P<high>\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*(?P<hk>[kK])?\s*"
    r"(?P<suffix>USD|EUR|GBP|CAD|AUD|NZD|CHF|PLN|CZK|SEK|NOK|DKK|INR|SGD|MXN|BRL|JPY|CNY|\$|€|£|¥)?",
    re.I,
)
CURRENCY_NAMES = {
    "USD": "USD",
    "EUR": "EUR",
    "GBP": "GBP",
    "CAD": "CAD",
    "AUD": "AUD",
    "NZD": "NZD",
    "CHF": "CHF",
    "PLN": "PLN",
    "CZK": "CZK",
    "SEK": "SEK",
    "NOK": "NOK",
    "DKK": "DKK",
    "INR": "INR",
    "SGD": "SGD",
    "MXN": "MXN",
    "BRL": "BRL",
    "JPY": "JPY",
    "CNY": "CNY",
    "€": "EUR",
    "£": "GBP",
}


def _number(value, multiplier=1):
    if value is None or value == "":
        return None
    try:
        n = Decimal(str(value).replace(",", "")) * Decimal(str(multiplier))
    except (InvalidOperation, ValueError):
        return None
    if n <= 0:
        return None
    return int(n) if n == n.to_integral_value() else float(n)


def _period(text: str) -> str:
    s = text.lower()
    if re.search(r"\b(per\s+year|annually|annual(?:ized|ised)?|yearly|/\s*year)\b", s):
        return "year"
    if re.search(r"\b(per\s+month|monthly|/\s*month)\b", s):
        return "month"
    if re.search(r"\b(per\s+hour|hourly|/\s*hour)\b", s):
        return "hour"
    return "unknown"


def _kind(text: str, fallback: str = "unknown") -> str:
    s = text.lower()
    if re.search(r"\b(total compensation|total comp|ote|on.target earnings)\b", s):
        return "total"
    if re.search(r"\b(base salary|base pay|base compensation)\b", s):
        return "base"
    if re.search(r"\bsalary\b", s):
        return "salary"
    return fallback


def _currency(code: str, context: str = "") -> str:
    raw = (code or "").upper()
    if raw in CURRENCY_NAMES:
        return CURRENCY_NAMES[raw]
    if raw == "$":
        if re.search(
            r"\b(usd|united states|usa|u\.s\.|san francisco|new york|seattle|austin|boston|california|texas)\b",
            context,
            re.I,
        ):
            return "USD"
        return "unknown"
    if raw == "¥":
        return "unknown"
    return "unknown"


def compensation_from_text(text: str, url: str, context: str = "") -> list[dict]:
    """Return only explicitly currency-marked numeric ranges; no inferred currency/period."""
    out = []
    for match in RANGE_RE.finditer(text or ""):
        currency_tokens = [
            x for x in (match.group("left"), match.group("right"), match.group("suffix")) if x
        ]
        if not currency_tokens:
            continue
        prefix = text[max(0, match.start() - 60) : match.start()]
        prefix = re.split(r"[.;\n]", prefix)[-1]
        if re.search(
            r"\b(equity|stock|bonus|commission|benefit|allowance|reimbursement|learning\s+budget)\b",
            prefix,
            re.I,
        ):
            continue
        normalized = {_currency(x, context) for x in currency_tokens}
        if len(normalized) > 1:
            continue
        currency = next(iter(normalized))
        shared_k = bool(match.group("lk") or match.group("hk"))
        low = _number(match.group("low"), 1000 if shared_k else 1)
        high = _number(match.group("high"), 1000 if shared_k else 1)
        if low is None or high is None:
            continue
        if low > high:
            continue
        snippet = match.group(0).strip()
        nearby = text[max(0, match.start() - 35) : match.end() + 55]
        out.append(
            {
                "text": snippet,
                "currency": currency,
                "period": _period(nearby),
                "kind": _kind(nearby),
                "min": low,
                "max": high,
                "context": context or "",
                "source": "vacancy",
                "url": url,
            }
        )
    return _unique_compensation(out)


def _unique_compensation(records):
    result, seen = [], set()
    for item in records:
        key = tuple(
            item.get(k)
            for k in ("text", "currency", "period", "kind", "min", "max", "context", "url")
        )
        if key not in seen:
            seen.add(key)
            result.append(item)
    return result


def compensation_from_ashby(item: dict, url: str, context: str = "") -> list[dict]:
    comp = item.get("compensation") or {}
    if item.get("shouldDisplayCompensationOnJobPostings") is False:
        return []
    records = []
    tiers = comp.get("compensationTiers") or []
    for tier in tiers:
        tier_context = "; ".join(
            str(x) for x in (tier.get("title"), tier.get("additionalInformation"), context) if x
        )
        components = tier.get("components") or []
        has_structured = False
        for part in components:
            typ = str(part.get("compensationType", "")).lower()
            if typ not in ("salary", "base salary", "compensation"):
                continue
            lo, hi = _number(part.get("minValue")), _number(part.get("maxValue"))
            if lo is None and hi is None:
                continue
            has_structured = True
            interval = str(part.get("interval", "")).upper()
            period = (
                "year"
                if "YEAR" in interval
                else "month"
                if "MONTH" in interval
                else "hour"
                if "HOUR" in interval
                else "unknown"
            )
            summary = str(part.get("summary") or tier.get("tierSummary") or "").strip()
            kind = _kind(summary, "salary")
            currency = str(part.get("currencyCode") or "unknown").upper()
            records.append(
                {
                    "text": summary or "Опубликованная зарплата",
                    "currency": currency,
                    "period": period,
                    "kind": kind,
                    "min": lo,
                    "max": hi,
                    "context": tier_context,
                    "source": "vacancy",
                    "url": url,
                }
            )
        if not has_structured:
            summary = str(tier.get("tierSummary") or "")
            records.extend(compensation_from_text(summary, url, tier_context))
    if not tiers:
        for part in comp.get("summaryComponents") or []:
            if str(part.get("compensationType", "")).lower() not in (
                "salary",
                "base salary",
                "compensation",
            ):
                continue
            lo, hi = _number(part.get("minValue")), _number(part.get("maxValue"))
            if lo is None and hi is None:
                continue
            interval = str(part.get("interval", "")).upper()
            period = (
                "year"
                if "YEAR" in interval
                else "month"
                if "MONTH" in interval
                else "hour"
                if "HOUR" in interval
                else "unknown"
            )
            summary = str(part.get("summary") or comp.get("compensationTierSummary") or "").strip()
            records.append(
                {
                    "text": summary or "Опубликованная зарплата",
                    "currency": str(part.get("currencyCode") or "unknown").upper(),
                    "period": period,
                    "kind": _kind(summary, "salary"),
                    "min": lo,
                    "max": hi,
                    "context": context,
                    "source": "vacancy",
                    "url": url,
                }
            )
        if not records:
            records.extend(
                compensation_from_text(str(comp.get("compensationTierSummary") or ""), url, context)
            )
    return _unique_compensation(records)


def compensation_from_greenhouse(row: dict, url: str, context: str = "") -> list[dict]:
    result = []
    for pay in row.get("pay_input_ranges") or []:
        lo, hi = _number(pay.get("min_cents"), 0.01), _number(pay.get("max_cents"), 0.01)
        if lo is None and hi is None:
            continue
        currency = str(pay.get("currency_type") or "unknown").upper()
        detail = " ".join(str(pay.get(k) or "") for k in ("title", "blurb", "content")).strip()
        period = _period(detail)
        kind = _kind(detail, "salary")
        money = f"{currency} " if currency != "unknown" else ""
        fmt = lambda n: f"{n:,.2f}".rstrip("0").rstrip(".") if isinstance(n, float) else f"{n:,}"
        range_text = (
            (f"{money}{fmt(lo)}" if lo is not None else "")
            + "–"
            + (fmt(hi) if hi is not None else "")
        )
        result.append(
            {
                "text": range_text,
                "currency": currency,
                "period": period,
                "kind": kind,
                "min": lo,
                "max": hi,
                "context": "; ".join(x for x in (str(pay.get("title") or ""), context) if x),
                "source": "vacancy",
                "url": url,
            }
        )
    return _unique_compensation(result)


def compensation_from_lever(row: dict, url: str, context: str = "") -> list[dict]:
    value = row.get("salaryRange")
    if not isinstance(value, dict):
        return []
    lo, hi = _number(value.get("min")), _number(value.get("max"))
    if lo is None and hi is None:
        return []
    interval = str(value.get("interval", "")).lower()
    period = (
        "year"
        if "year" in interval
        else "month"
        if "month" in interval
        else "hour"
        if "hour" in interval
        else "unknown"
    )
    currency = str(value.get("currency") or "unknown").upper()
    result = {
        "text": str(row.get("salaryDescriptionPlain") or "").strip()
        or f"{currency} {lo if lo is not None else ''}–{hi if hi is not None else ''}",
        "currency": currency,
        "period": period,
        "kind": "salary",
        "min": lo,
        "max": hi,
        "context": context,
        "source": "vacancy",
        "url": url,
    }
    return [result]


VISA_NO = [
    re.compile(r"\bno\s+(?:visa\s+)?sponsorship\b", re.I),
    re.compile(
        r"\b(?:do not|don't|does not|doesn't|will not|won't)\s+(?:provide|offer|support)\s+(?:any\s+)?(?:visa\s+)?sponsorship\b",
        re.I,
    ),
    re.compile(
        r"\b(?:cannot|can't|unable to|not able to)\s+(?:provide|offer|support|sponsor)[^.]{0,80}(?:visa|sponsorship|work permit|transfer)",
        re.I,
    ),
    re.compile(
        r"\b(?:visa\s+)?sponsorship\s+(?:is\s+)?(?:not available|unavailable|isn't available)", re.I
    ),
    re.compile(r"\bnot eligible for (?:visa )?sponsorship\b", re.I),
]
VISA_YES = [
    re.compile(
        r"\b(?:we|company|employer)\s+(?:(?:can|will|do)\s+)?sponsor\s+(?:visas?|visa applications?)\b",
        re.I,
    ),
    re.compile(r"\bvisa sponsorship\s+(?:is\s+)?(?:available|provided|offered|supported)\b", re.I),
    re.compile(r"\b(?:provide|offer)\s+visa sponsorship\b", re.I),
]
VISA_CONDITIONAL = [
    re.compile(
        r"\b(?:may|might|case[- ]by[- ]case|depending on|eligible roles|some roles)\b[^.]{0,100}\b(?:visa|sponsor|sponsorship)\b",
        re.I,
    ),
    re.compile(
        r"\b(?:visa|sponsor|sponsorship)\b[^.]{0,100}\b(?:may|might|case[- ]by[- ]case|eligible roles|some roles)\b",
        re.I,
    ),
]
RELOC_YES = [
    re.compile(
        r"\b(?:relocation (?:assistance|support|package)|we (?:will|provide|offer) relocation|relocation provided)\b",
        re.I,
    )
]
RELOC_NO = [
    re.compile(
        r"\bno relocation (?:assistance|support|package)(?:\s+(?:is|will be))?(?:\s+not)?\s*(?:provided|offered|available)?\b",
        re.I,
    ),
    re.compile(
        r"\b(?:cannot|can't|unable to|do not|don't|will not|won't)\s+(?:provide|offer|support)\s+(?:any\s+)?relocation (?:assistance|support|package)\b",
        re.I,
    ),
]
RELOC_CONDITIONAL = [
    re.compile(
        r"\b(?:relocation (?:assistance|support|package))\b[^.]{0,50}\b(?:may|might|case[- ]by[- ]case|eligible)\b",
        re.I,
    ),
    re.compile(r"\b(?:may|might|case[- ]by[- ]case|eligible)\b[^.]{0,50}\brelocation\b", re.I),
]
AUTH_YES = [
    re.compile(
        r"\b(?:must|need to|needs to|required to)\s+(?:already\s+)?(?:be\s+)?(?:legally\s+)?(?:authorized|authorised) to work\b",
        re.I,
    ),
    re.compile(
        r"\b(?:need|requires?) (?:an? )?(?:existing )?(?:right|authorization|authorisation) to work\b",
        re.I,
    ),
    re.compile(r"\bexisting right to work\b", re.I),
]
AUTH_NO = [
    re.compile(r"\bno work authorization required\b", re.I),
    re.compile(r"\bwork authorization is not required\b", re.I),
]
CITIZEN_YES = [
    re.compile(r"\b(?:must|required to) be (?:a )?(?:u\.?s\.?|american|[a-z]+) citizens?\b", re.I),
    re.compile(r"\bcitizenship (?:is )?required\b", re.I),
]
CITIZEN_NO = [
    re.compile(r"\bno citizenship requirement\b", re.I),
    re.compile(r"\bcitizenship is not required\b", re.I),
]


def _matches(patterns, text):
    result = []
    for pattern in patterns:
        result.extend(m for m in pattern.finditer(text))
    return sorted(result, key=lambda m: m.start())


def _remove_negated_positive(positives, negatives, text):
    kept = []
    for match in positives:
        if any(not (match.end() <= neg.start() or match.start() >= neg.end()) for neg in negatives):
            continue
        prefix = text[max(0, match.start() - 30) : match.start()]
        if re.search(
            r"\b(?:not|no|cannot|can't|unable to|do not|don't|does not|doesn't|will not|won't)\s+(?:provide|offer|support)?\s*$",
            prefix,
            re.I,
        ):
            continue
        kept.append(match)
    return kept


def _status(yes, no, conditional=()):
    if yes and no:
        return "mixed"
    if conditional and (yes or no):
        return "conditional"
    if conditional:
        return "conditional"
    if yes:
        return "yes"
    if no:
        return "no"
    return "unknown"


def _evidence(axis, matches, url, context=""):
    return [
        {
            "axis": axis,
            "text": re.sub(r"\s+", " ", m.group(0)).strip(),
            "url": url,
            "context": context,
        }
        for m in matches
    ]


def _russia_assessment(mobility):
    if mobility["citizenship_required"] == "yes" or mobility["visa"] == "no":
        return {
            "status": "explicit_barrier",
            "text": "Явный барьер в тексте вакансии; нужен другой способ получить право на работу. Уточните применимость требования.",
        }
    if mobility["visa"] in ("yes", "conditional"):
        return {
            "status": "support_signal",
            "text": "Есть сигнал поддержки — уточнить, нанимают ли кандидатов из РФ и для какой страны/типа визы.",
        }
    return {
        "status": "insufficient_info",
        "text": "Недостаточно данных о найме из РФ и визовой поддержке; remote/Worldwide этого не подтверждает.",
    }


def analyze_mobility(text: str, url: str, context: str = "") -> dict:
    text = text or ""
    visa_no = _matches(VISA_NO, text)
    visa_yes = _remove_negated_positive(_matches(VISA_YES, text), visa_no, text)
    visa_cond = _matches(VISA_CONDITIONAL, text)
    # A country-scoped sponsor offer plus a different-location existing-right condition is conditional, not contradictory.
    country_scoped = re.search(
        r"sponsor\s+visas?\s+to\s+(Germany|United States|United Kingdom|Canada|Australia|France|Netherlands|Ireland|Spain|Portugal|Poland|Czech Republic|Switzerland|Singapore|Japan|India)\b",
        text,
        re.I,
    )
    country_other = re.search(
        r"(?:any|all) other (?:country|countries|location|locations)[^.]{0,100}(?:existing right|authorized|authorised)",
        text,
        re.I,
    )
    if country_scoped and country_other and visa_yes:
        visa_cond = list(visa_cond) + [country_scoped, country_other]
        visa_yes = []
        visa_no = []
    relocation_yes = _matches(RELOC_YES, text)
    relocation_no = _matches(RELOC_NO, text)
    relocation_yes = _remove_negated_positive(relocation_yes, relocation_no, text)
    relocation_cond = _matches(RELOC_CONDITIONAL, text)
    willingness = _matches([re.compile(r"\bmust be willing to relocate\b", re.I)], text)
    relocation = _status(relocation_yes, relocation_no, relocation_cond)
    if relocation == "unknown" and willingness:
        relocation_evidence = _evidence("relocation", willingness, url, context)
    else:
        relocation_evidence = _evidence(
            "relocation", relocation_yes + relocation_no + relocation_cond, url, context
        )
    auth_yes = _matches(AUTH_YES, text)
    auth_no = _matches(AUTH_NO, text)
    citizen_yes = _matches(CITIZEN_YES, text)
    citizen_no = _matches(CITIZEN_NO, text)
    conditions = {"visa": [], "relocation": []}
    if country_scoped:
        conditions["visa"].append(country_scoped.group(1).strip(" ;,."))
    if country_other:
        conditions["visa"].append("other countries/locations: existing work authorization required")
    evidence = relocation_evidence + _evidence("visa", visa_no + visa_yes + visa_cond, url, context)
    evidence += _evidence("work_authorization_required", auth_yes + auth_no, url, context)
    evidence += _evidence("citizenship_required", citizen_yes + citizen_no, url, context)
    mobility = {
        "relocation": relocation,
        "visa": _status(visa_yes, visa_no, visa_cond),
        "work_authorization_required": _status(auth_yes, auth_no),
        "citizenship_required": _status(citizen_yes, citizen_no),
        "conditions": conditions,
        "evidence": evidence,
    }
    mobility["russia_assessment"] = _russia_assessment(mobility)
    return mobility


def merge_compensation(a: list[dict], b: list[dict]) -> list[dict]:
    return _unique_compensation((a or []) + (b or []))


def merge_mobility(a: dict, b: dict) -> dict:
    axes = ("relocation", "visa", "work_authorization_required", "citizenship_required")
    result = {axis: a.get(axis, "unknown") for axis in axes}
    for axis in axes:
        left, right = a.get(axis, "unknown"), b.get(axis, "unknown")
        if left == right:
            result[axis] = left
        elif left == "unknown" or right == "unknown":
            result[axis] = "mixed"
        else:
            result[axis] = "mixed"
    conditions = {
        axis: list(
            dict.fromkeys(
                (a.get("conditions", {}).get(axis, []) or [])
                + (b.get("conditions", {}).get(axis, []) or [])
            )
        )
        for axis in ("visa", "relocation")
    }
    evidence, seen = [], set()
    for item in (a.get("evidence", []) or []) + (b.get("evidence", []) or []):
        key = (item.get("axis"), item.get("text"), item.get("url"))
        if key not in seen:
            seen.add(key)
            evidence.append(item)
    result.update({"conditions": conditions, "evidence": evidence})
    result["russia_assessment"] = _russia_assessment(result)
    return result


def enrich_job(job) -> None:
    """Fill only absent salary facts and text-derived mobility; call once per selected job."""
    if not job.compensation:
        job.compensation = compensation_from_text(
            job.description, job.listing_url or job.url, job.location
        )
    if job.source != "itrelocate":
        job.mobility = analyze_mobility(job.description, job.url, job.location)
        return
    context = "Автоматический пересказ ITRelocate"
    job.mobility = analyze_mobility(job.description, job.listing_url, context)
    negative = re.search(
        r"(?:\bбез (?:помощи с )?релокаци\w*|релокаци\w*[^.!?;\n]{0,42}\bне (?:спонсиру\w*|предоставля\w*|предусмотр\w*|поддержива\w*|требу\w*))",
        job.description,
        re.I,
    )
    if negative:
        job.mobility["relocation"] = "no"
        job.mobility["evidence"].append(
            {"axis": "relocation", "text": negative[0], "url": job.listing_url, "context": context}
        )
    elif job.relocation_tag and job.mobility["relocation"] == "unknown":
        job.mobility["relocation"] = "conditional"
        job.mobility["evidence"].append(
            {
                "axis": "relocation",
                "text": "ITRelocate пометил вакансию как «Релокация».",
                "url": job.listing_url,
                "context": "Условия переезда нужно сверить у работодателя.",
            }
        )


def merge_job_details(target, other) -> None:
    target.compensation = merge_compensation(target.compensation, other.compensation)
    if target.mobility and other.mobility:
        target.mobility = merge_mobility(target.mobility, other.mobility)
    elif other.mobility:
        target.mobility = other.mobility


def levels_reference(company: str, job_title: str, supported: list[str]) -> dict:
    key = re.sub(r"[^a-z0-9]", "", company.lower())
    canonical = next(
        (name for name in supported if re.sub(r"[^a-z0-9]", "", name.lower()) == key), None
    )
    params = {
        "company": canonical or company,
        "track": "Software Engineer",
        "hide_selector": "false",
    }
    if canonical:
        url = "https://www.levels.fyi/charts_embed.html?" + urlencode(params)
        return {
            "supported": True,
            "label": "Ориентир по компании от Levels.fyi",
            "url": url,
            "note": "Это не вилка данной вакансии; тип компенсации и валюта указаны в графике.",
        }
    query = quote(f"site:levels.fyi {company} software engineer compensation")
    return {
        "supported": False,
        "label": "Найти на Levels.fyi (поиск)",
        "url": "https://www.google.com/search?q=" + query,
        "note": "Внешний поиск по компании; показатели не относятся к этой вакансии.",
    }


def h1b_search(company: str) -> dict:
    query = quote(f"site:h1bgrader.com/h1b-sponsors/ {company}")
    return {
        "url": "https://www.google.com/search?q=" + query,
        "label": "История H-1B (внешний поиск)",
        "note": "История работодателя не равна одобрению вашей петиции или визы.",
    }
