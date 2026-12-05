"""Разбор вакансии под резюме и под кандидата из РФ — перенос браузерной логики отчёта VacPar.

Всё считается по тексту: требования вычленяются из раздела «Requirements / Qualifications»,
каждое сверяется со строками резюме по словарю навыков и требованию к стажу. Это подсказка,
а не вердикт: интерфейс так и подписывает результат.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Literal

from app.db.models.jobs import JobPosting
from app.services.jobs.geo import posting_countries
from app.services.jobs.skills import RESUME_SKILLS
from app.services.jobs.vacpar import core

Kind = Literal["found", "partial", "missing", "manual"]
Tone = Literal["found", "partial", "missing", "manual"]

_I = re.I
REQUIREMENT_SKILLS: tuple[tuple[str, re.Pattern[str]], ...] = RESUME_SKILLS + tuple(
    (label, re.compile(pattern, flags))
    for label, pattern, flags in (
        ("TypeScript", r"\btypescript\b", _I),
        ("JavaScript", r"\bjavascript\b|\bes6\b", _I),
        ("Node.js", r"\bnode[. ]?js\b", _I),
        ("React", r"\breact(?:\.js)?\b", _I),
        ("Java", r"\bjava\b", _I),
        (
            "Go",
            r"\bgolang\b|\b(?:python|java|rust)\s+(?:or|and)\s+go\b"
            r"|\bgo\s+(?:or|and)\s+(?:python|java|rust)\b|\b(?:in|with)\s+Go\b",
            0,
        ),
        ("Rust", r"\brust\b", _I),
        ("C++", r"\bc\+\+(?!\w)", _I),
        ("C#", r"\bc#(?!\w)", _I),
        ("SQL", r"\bsql\b", _I),
        ("NoSQL", r"\bnosql\b", _I),
        ("GraphQL", r"\bgraphql\b", _I),
        ("AWS", r"\baws\b|amazon web services", _I),
        ("Azure", r"\bazure\b", _I),
        ("Google Cloud", r"\bgcp\b|google cloud", _I),
        ("Terraform", r"\bterraform\b", _I),
        ("PyTorch", r"\bpytorch\b", _I),
        ("TensorFlow", r"\btensorflow\b", _I),
        ("Ray", r"\bRay\b", 0),
        ("ETL", r"\b(?:etl|elt)\b", _I),
        ("Pytest", r"\bpytest\b", _I),
        ("Flask", r"\bflask\b", _I),
        ("DRF", r"\bdrf\b|django rest framework", _I),
        ("Webhooks", r"\bwebhooks?\b|вебхук", _I),
        ("dbt", r"\bdbt\b", _I),
        ("MLflow", r"\bmlflow\b", _I),
        ("MLOps", r"\bmlops\b", _I),
        ("LLM evaluation", r"llm eval|lm eval|rag eval|оценка качества моделей", _I),
        ("Backend", r"\bback[ -]?end\b", _I),
        ("System design", r"\bsystems? design\b|\bdesigning systems\b", _I),
    )
)

_L = r"[^\W\d_]"  # буква (аналог \p{L})
_CORE_HEADING = (
    "required qualifications|minimum qualifications|basic qualifications"
    "|qualifications you['’]ll need|what you['’]ll need|what you bring(?: to the team)?"
    "|what you['’]ll bring|what you will bring|what you have|who you are"
    "|what we['’]re looking for|what we are looking for|what you need(?: to succeed)?"
    "|must[ -]haves?|обязательные требования|минимальные требования"
    "|чего жд[её]м от (?:вас|тебя)|что мы ожидаем|что жд[её]м от (?:вас|тебя)|наши ожидания"
)
_END_HEADING = (
    "preferred qualifications|other qualifications|additional qualifications|nice[ -]to[ -]haves?"
    "|bonus points|preferred skills|what we offer|what you['’]ll do|what you will do"
    "|responsibilities|how to apply|compensation(?: and benefits)?|pay range transparency"
    "|benefits(?: and perks)?|equal opportunity(?: employer)?|что предлагаем|мы предлагаем"
    "|условия работы|приветствуется|будет плюсом"
)
_CORE_HEADING_RE = re.compile(f"^(?:{_CORE_HEADING})$", _I)
_HEADINGS_RE = re.compile(rf"(^|[\n.!?]\s+|\s)({_CORE_HEADING}|{_END_HEADING})(?=[:\n. ]|$)", _I)
_MARK_HEADING_RE = re.compile(
    r"(^|\n)([ \t]*)(?:requirements|qualifications|требования)(?=\s*(?::|\r?\n|$))", _I
)
_REQUIREMENT_START = re.compile(
    r"^(?:you (?:must|have|bring|are)|must (?:have|be|possess)"
    r"|(?:at least |minimum (?:of )?)?\d+\+?\s+years?"
    r"|(?:strong |solid |proven |deep |practical |significant |demonstrated |hands-on |extensive )*"
    r"(?:experience|knowledge|understanding|proficiency|expertise|familiarity|fluency|skills"
    r"|track record)"
    rf"|(?:обязательн{_L}*|необходим{_L}*|опыт|знани{_L}*|владени{_L}*|от \d+ лет)(?=\s|$))",
    _I,
)
EXPLICIT_REQUIREMENT = re.compile(
    r"\b(?:must (?:have|be|possess)|is required|are required|at least \d+ years?"
    rf"|minimum of \d+ years?)\b|(?:обязательн{_L}*|требуется)\s",
    _I,
)
_OPTIONAL_REQUIREMENT = re.compile(
    r"\b(?:nice to have|preferred|a plus|bonus(?: points)?|optional|desirable)\b"
    r"|(?:желательно|будет плюсом|приветствуется)",
    _I,
)
_YEARS = re.compile(
    r"\b(\d{1,2})(?:\s*[–-]\s*\d{1,2})?\s*\+?\s*(?:years?|yrs?)\b"
    r"|(?:^|\s)(\d{1,2})\s*\+?\s*(?:лет|года)(?=\s|$|[.,])",
    _I,
)
_SPLIT = re.compile(
    r"\r?\n|[•●▪]|(?<=[.!?])\s+(?=[A-ZА-ЯЁ])"
    r"|\s+(?=(?:(?:Proven |Extensive |Deep |Hands-on |Strong |Demonstrated )?"
    r"(?:Experience (?:with|in|building|working)|Proficiency in|Excellent communication"
    r"|Knowledge of)))"
    r"|\s+(?=-(?: |\t))"
)
_NEGATIVE = re.compile(
    r"\b(?:no experience|never used|without experience|not familiar|learning|beginner)\b"
    r"|без опыта|нет опыта|изучаю",
    _I,
)
_CONTACT = re.compile(r"@|https?://|\+?\d[ (\d).-]{8,}\d")


def _years(match: re.Match[str] | None) -> int:
    return int(match.group(1) or match.group(2)) if match else 0


def requirement_rows(description: str) -> list[str]:
    """Строки обязательных требований; без явного раздела — только строки с «must / required»."""
    text = description or ""
    marked = _MARK_HEADING_RE.sub(r"\1\2Required qualifications", text)
    headings = list(_HEADINGS_RE.finditer(marked))
    sections = [
        marked[m.end() : headings[i + 1].start() if i + 1 < len(headings) else len(marked)]
        for i, m in enumerate(headings)
        if _CORE_HEADING_RE.match(m.group(2))
    ]

    def split(section: str) -> list[str]:
        parts = (re.sub(r"^[:.;\s–—*-]+", "", p.strip()) for p in _SPLIT.split(section) if p)
        return [p for p in parts if p]

    if sections:
        candidates = [
            line
            for section in sections
            for line in split(section)
            if _REQUIREMENT_START.search(line)
            or EXPLICIT_REQUIREMENT.search(line)
            or any(p.search(line) for _, p in REQUIREMENT_SKILLS)
        ]
    else:
        candidates = [line for line in split(text) if EXPLICIT_REQUIREMENT.search(line)]
    seen: dict[str, None] = {}
    for line in candidates:
        if 11 <= len(line) <= 390 and not _OPTIONAL_REQUIREMENT.search(line):
            seen.setdefault(line, None)
    return list(seen)[:30]


def resume_lines(text: str) -> list[str]:
    return [
        line.strip()
        for line in re.split(r"\n|(?<=[.!?])\s+(?=[A-ZА-ЯЁ])", text or "")
        if line.strip()
    ]


@dataclass
class Requirement:
    requirement: str
    kind: Kind
    evidence: list[str] = field(default_factory=list)
    labels: list[str] = field(default_factory=list)
    gaps: list[str] = field(default_factory=list)
    min_years: int = 0
    has_duration: bool = False


def requirement_evidence(requirement: str, lines: list[str]) -> Requirement:
    tests = [(label, p) for label, p in REQUIREMENT_SKILLS if p.search(requirement)]
    min_years = _years(_YEARS.search(requirement))
    if not tests and not min_years:
        return Requirement(requirement, "manual")
    candidates = []
    for line in lines:
        if _NEGATIVE.search(line):
            continue
        hits = [label for label, p in tests if p.search(line)]
        number = _years(_YEARS.search(line))
        enough = bool(min_years and number and number >= min_years)
        if hits or (not tests and enough):
            candidates.append((line, hits, enough))
    candidates.sort(key=lambda c: (not c[2], -len(c[1])))
    best = candidates[:2]
    labels = list(dict.fromkeys(label for _, hits, _ in best for label in hits))
    evidence = [line for line, _, _ in best]
    choices = re.split(r"\s+(?:or|или)\s+", requirement, flags=_I)
    alternative = (
        len(tests) == 2
        and len(choices) == 2
        and all(sum(1 for _, p in tests if p.search(c)) == 1 for c in choices)
    )
    all_skills = bool(tests) and (bool(labels) if alternative else len(labels) == len(tests))
    has_duration = any(
        enough and len(hits) >= (1 if alternative else len(tests)) for _, hits, enough in best
    )
    if not evidence:
        kind: Kind = "missing"
    elif all_skills and (not min_years or has_duration):
        kind = "found"
    else:
        kind = "partial"
    gaps = [] if all_skills else [label for label, _ in tests if label not in labels]
    return Requirement(requirement, kind, evidence, labels, gaps, min_years, has_duration)


@dataclass
class Fit:
    details: list[Requirement]

    @property
    def found(self) -> int:
        return sum(1 for d in self.details if d.kind == "found")

    @property
    def partial(self) -> int:
        return sum(1 for d in self.details if d.kind == "partial")


def fit_for(description: str, resume_text: str) -> Fit:
    lines = resume_lines(resume_text)
    return Fit([requirement_evidence(r, lines) for r in requirement_rows(description)])


# ==================== Условия найма для кандидата из РФ ====================

_PUBLISHED_SUPPORT = {"yes", "conditional", "mixed"}
_FORMATS = {"remote", "hybrid", "onsite", "mixed", "unknown"}
_WORLD = re.compile(
    r"\b(?:worldwide|anywhere in the world|global remote|remote[ :,–-]+global)\b", _I
)
_RUSSIA = re.compile(r"\brussia(?:n federation)?\b|росси[яию]|\bmoscow\b|москв[аеу]", _I)
_RESTRICTION = re.compile(
    r"(?:except|excluding)\s+(?:of\s+)?Russia\b|не (?:нанимаем|рассматриваем)\s+[^.!?]{0,48}из России",
    _I,
)
_LOCATION_RULE = re.compile(
    r"\b(?:you|applicants?|candidates?|employees?)\s+(?:must|need to|are required to)\s+"
    r"(?:currently\s+)?(?:be (?:based|located)|reside|live)\s+(?:in|within)\s+[^.!?\n]{3,125}",
    _I,
)
_EXPLICIT_REMOTE = re.compile(
    r"\bremote\s*[-–—:(]\s*[^;|)]+|[^,;|]+\(remote\)|\b(?:remote\s+(?:in|from|within)\s+[^;|]+)"
    r"|\bremote\s+(?:US|USA|UK|EU|Canada|Europe|Worldwide|EMEA)\b"
    r"|\b(?:US|USA|UK|EU|Canada|Europe|Worldwide|EMEA)\s+remote\b",
    _I,
)
COUNTRIES: tuple[tuple[str, re.Pattern[str]], ...] = tuple(
    (name, re.compile(pattern, _I))
    for name, pattern in (
        (
            "США",
            r"\b(?:united states|usa|U\.S\.|US|new york|san francisco|seattle|austin|boston"
            r"|los angeles)\b",
        ),
        (
            "Канада",
            r"\b(?:canada|ontario|toronto|qu[eé]bec|montr[eé]al"
            r"|vancouver(?!\s*,?\s+(?:wa|washington)\b))\b",
        ),
        ("Великобритания", r"\b(?:united kingdom|uk|london|england|scotland|wales)\b"),
        ("Германия", r"\b(?:germany|berlin|munich|münchen|hamburg|frankfurt)\b"),
        ("Франция", r"\b(?:france|paris|lyon)\b"),
        ("Испания", r"\b(?:spain|madrid|barcelona)\b"),
        ("Нидерланды", r"\b(?:netherlands|amsterdam)\b"),
        ("Польша", r"\b(?:poland|warsaw|krak[oó]w|wroc[łl]aw)\b"),
        ("Ирландия", r"\b(?:ireland|dublin)\b"),
        ("Португалия", r"\b(?:portugal|lisbon)\b"),
        ("Финляндия", r"\b(?:finland|helsinki)\b"),
        ("Швеция", r"\b(?:sweden|stockholm)\b"),
        ("Австралия", r"\b(?:australia|sydney|melbourne)\b"),
        ("Индия", r"\b(?:india|bengaluru|bangalore)\b"),
        (
            "Россия",
            r"\b(?:russia|russian federation|moscow|saint petersburg)\b|росси[яию]|москв[аеу]",
        ),
        (
            "Грузия",
            r"\b(?:tbilisi|batumi|georgia(?!,?\s+(?:usa|us)\b))\b|грузи[яию]|тбилиси|батуми",
        ),
        ("Армения", r"\b(?:armenia|yerevan|gyumri)\b|армени|ереван"),
        ("ОАЭ", r"\b(?:united arab emirates|uae|dubai|abu dhabi|sharjah)\b|оаэ|дубай"),
        ("Казахстан", r"\b(?:kazakhstan|almaty|astana)\b|казахстан|алматы|астана"),
        ("Кипр", r"\b(?:cyprus|limassol|nicosia|larnaca|paphos)\b|кипр|лимас[с]?ол"),
        (
            "Вьетнам",
            r"\b(?:viet\s?nam|việt nam|hanoi|ho chi minh|saigon|da nang)\b|вьетнам|ханой|хошимин",
        ),
    )
)
_REGION_COUNTRY = {
    "us": "США",
    "ru": "Россия",
    "ge": "Грузия",
    "kz": "Казахстан",
    "cy": "Кипр",
    "vn": "Вьетнам",
}


def work_format(job: JobPosting) -> str:
    if job.workplace in _FORMATS:
        return job.workplace
    suffixes = re.findall(
        r"\((?:remote|hybrid|on[ -]?site|in[ -]office)(?:\s+[^()]+)?\)", job.title or "", _I
    )
    text = " ".join([job.location or "", *suffixes])
    hybrid = bool(re.search(r"\bhybrid\b", text, _I)) or bool(
        re.search(
            r"\b(?:we (?:use|follow|operate (?:on|under)) (?:a |our )?hybrid work(?:ing)? "
            r"(?:model|policy)|this (?:role|position|job) (?:is|will be) (?:a )?hybrid)\b",
            job.description or "",
            _I,
        )
    )
    onsite = bool(re.search(r"\b(?:on[ -]?site|in[ -]office)\b", text, _I))
    remote = bool(re.search(r"\b(?:remote|anywhere|worldwide|work from home|wfh)\b", text, _I))
    if hybrid + onsite + remote > 1:
        return "mixed"
    if hybrid:
        return "hybrid"
    if onsite:
        return "onsite"
    return "remote" if remote or job.remote or "remote" in (job.regions or []) else "unknown"


def countries(job: JobPosting, location: str | None = None) -> list[str]:
    """Страны из локации; для СНГ, США, Кипра и Вьетнама — по регионам сбора."""
    loc = job.location if location is None else location
    by_region = {_REGION_COUNTRY[r] for r in (job.regions or []) if r in _REGION_COUNTRY}
    irish = re.sub(
        r"\b(?:US-CA-Dublin|dublin[\s,(-]+(?:california|ca|united states|usa|us))\b",
        "",
        loc,
        flags=_I,
    )
    found = []
    for name, pattern in COUNTRIES:
        if location is None and name in _REGION_COUNTRY.values():
            if name in by_region:
                found.append(name)
            continue
        if pattern.search(irish if name == "Ирландия" else loc):
            found.append(name)
    if not found and location is None and "eu" in (job.regions or []):
        return ["Европа · страна не указана"]
    return found


@dataclass
class Scope:
    label: str
    quote: str = ""


def remote_scope(job: JobPosting) -> Scope:
    """Откуда можно работать: метка и цитата из локации или текста."""
    area = job.location or ""
    if work_format(job) != "remote":
        return Scope("География по объявлению", area)
    desc = job.description or ""
    restriction = _LOCATION_RULE.search(desc)
    explicit = _EXPLICIT_REMOTE.search(area)
    scope = (
        restriction.group(0)
        if restriction
        else explicit.group(0)
        if explicit
        else area
        if re.match(r"^remote\b", area, _I) and countries(job)
        else ""
    )
    world_desc = re.search(r"\b(?:work from anywhere in the world|remote worldwide)\b", desc, _I)
    if not restriction and (_WORLD.search(area) or (not scope and world_desc)):
        return Scope(
            "Указана международная удалёнка",
            area if _WORLD.search(area) else world_desc.group(0) if world_desc else "",
        )
    if scope:
        found = countries(job, scope)
        region = bool(re.search(r"\b(?:europe|eu|emea)\b", scope, _I))
        if found == ["Канада"] and not region:
            return Scope("Удалённо из Канады", scope)
        return Scope(
            "Удалёнка с географией" if found or region else "Указано ограничение по месту", scope
        )
    return Scope("Страна найма не указана явно")


@dataclass
class Signals:
    visa: bool
    relocation: bool
    blocked: bool


def relocation_signals(mobility: dict) -> Signals:
    mob = mobility or {}
    evidence = [e for e in mob.get("evidence") or [] if isinstance(e, dict)]

    def supported(axis: str) -> bool:
        return mob.get(axis) in _PUBLISHED_SUPPORT and any(
            e.get("axis") == axis and e.get("text") for e in evidence
        )

    visa, relocation = supported("visa"), supported("relocation")
    blocked = (
        mob.get("visa") == "no"
        or mob.get("citizenship_required") == "yes"
        or (
            mob.get("work_authorization_required") == "yes"
            and not (visa and mob.get("visa") in ("conditional", "mixed"))
        )
    )
    return Signals(visa, relocation, blocked)


@dataclass
class Verdict:
    tone: Tone
    label: str
    note: str = ""


def _quote(mobility: dict, *axes: str) -> str:
    for e in mobility.get("evidence") or []:
        if isinstance(e, dict) and e.get("axis") in axes and e.get("text"):
            return str(e["text"])
    return ""


def hiring_readiness(job: JobPosting) -> Verdict:
    """Можно ли откликнуться из РФ: по цитатам из вакансии, а не по догадкам."""
    mob = job.mobility or {}
    fmt = work_format(job)
    scope = remote_scope(job)
    scope_text = scope.quote or job.location or ""
    local = "ru" in (job.regions or []) and fmt != "remote"
    support = relocation_signals(mob)
    restriction = _RESTRICTION.search(job.description or "")
    if restriction:
        return Verdict("missing", "Ограничение для кандидатов из РФ", restriction.group(0))
    work_quote = _quote(mob, "work_authorization_required", "citizenship_required")
    if not local and mob.get("citizenship_required") == "yes":
        return Verdict("partial", "Проверь требование к гражданству", work_quote)
    if not local and mob.get("work_authorization_required") == "yes" and not support.visa:
        return Verdict(
            "missing",
            "Указано требование права на работу",
            work_quote or "Для профиля без зарубежного разрешения это барьер.",
        )
    if local or (fmt == "remote" and _RUSSIA.search(scope_text) and scope.quote):
        return Verdict("found", "Россия указана", scope_text)
    if support.visa:
        return Verdict("partial", "Указана визовая поддержка", _quote(mob, "visa") or scope_text)
    if fmt == "remote" and scope.label == "Указана международная удалёнка":
        return Verdict("partial", "Международная удалёнка", "Уточни возможность оформления из РФ.")
    if mob.get("visa") == "no":
        return Verdict("missing", "Визовая поддержка исключена", _quote(mob, "visa") or scope_text)
    if fmt == "remote" and scope.quote:
        return Verdict("partial", "Удалёнка с ограничением по месту", scope.quote)
    return Verdict(
        "manual",
        "Уточнить условия найма",
        scope_text or "Локация или право на работу не указаны.",
    )


_LEADS_TEAM = re.compile(r"engineering manager|team[ -]?lead|руководител|техлид", _I)
_LEADERSHIP = re.compile(
    r"\b(?:led|managed|mentored|hired)\b.{0,60}\b(?:team|engineers|developers)\b"
    r"|руководил[аи]?|управлял[аи]? командой|менторил[аи]?",
    _I,
)


def resume_readiness(job: JobPosting, title: str, resume_text: str, fit: Fit) -> Verdict:
    """Насколько резюме подтверждает обязательные требования."""
    checked = [d for d in fit.details if d.kind != "manual"]
    manual = len(fit.details) - len(checked)
    if checked:
        rest = len(checked) - fit.found - fit.partial
        note = (
            f"{title} · {fit.found} подтверждено, {fit.partial} частично, {rest} без подтверждения"
            + (f" · {manual} вручную" if manual else "")
        )
    else:
        note = "В объявлении не удалось выделить достаточно конкретные требования."
    if len(checked) < 2:
        return Verdict("manual", "Мало данных для оценки", note)
    core_gap = any(
        d.kind != "found"
        and ((d.min_years and not d.has_duration) or EXPLICIT_REQUIREMENT.search(d.requirement))
        for d in checked
    )
    if _LEADS_TEAM.search(job.title or "") and not any(
        _LEADERSHIP.search(line) for line in resume_lines(resume_text)
    ):
        return Verdict("partial", "Проверь опыт руководства", note)
    if fit.found >= 2 and fit.found / len(checked) >= 2 / 3 and not core_gap:
        return Verdict("found", "Хорошее совпадение по резюме", note)
    if fit.found or fit.partial:
        return Verdict("partial", "Частичное совпадение", note)
    return Verdict("missing", "Ключевые требования без подтверждения", note)


# ==================== Совет и черновик письма ====================


def _acceptable(line: str) -> bool:
    return 12 <= len(line) <= 300 and not _CONTACT.search(line)


def resume_proof(job: JobPosting, fit: Fit, resume_text: str) -> list[str]:
    """До двух строк резюме, которые лучше всего подтверждают требования вакансии."""
    confirmed = [line for d in fit.details if d.kind in ("found", "partial") for line in d.evidence]
    good = list(dict.fromkeys(line for line in confirmed if _acceptable(line)))
    if good:
        return good[:2]
    tags = set(job.matched or []) | set(job.skills or [])
    tests = [p for label, p in REQUIREMENT_SKILLS if label in tags]
    return [
        line
        for line in resume_lines(resume_text)
        if _acceptable(line) and not _NEGATIVE.search(line) and any(p.search(line) for p in tests)
    ][:2]


@dataclass
class AdviceItem:
    requirement: str
    action: str


def advice(fit: Fit) -> list[AdviceItem]:
    """Что уточнить перед подачей: сначала неподтверждённые требования."""
    rank = {"missing": 0, "partial": 1, "manual": 2}
    gaps = sorted((d for d in fit.details if d.kind in rank), key=lambda d: rank[d.kind])
    items = []
    for d in gaps[:4]:
        actions = []
        if d.gaps:
            actions.append(
                f"Если есть опыт с {', '.join(d.gaps)}, добавьте проект и укажите, за что отвечали."
            )
        if d.min_years and not d.has_duration:
            actions.append(
                f"Проверьте требование к стажу ({d.min_years}+). "
                "Укажите свой фактический срок в релевантной роли."
            )
        if not actions:
            actions.append(
                "Сверьте с вакансией. Если можете подтвердить, приведите конкретный пример."
            )
        items.append(AdviceItem(d.requirement, " ".join(actions)))
    return items


def template_letter(company: str, title: str, proof: list[str]) -> tuple[str, str]:
    """Тема и текст письма по шаблону VacPar — на английском, как ждут зарубежные работодатели."""
    body = f"Hi {company} hiring team,\n\nI'm interested in the {title} role."
    if proof:
        points = "\n".join("• " + re.sub(r"^[-•]\s+", "", line) for line in proof)
        body += f"\n\nA few relevant points from my resume:\n{points}"
    body += (
        "\n\nI'd be glad to discuss how my experience could help your team. "
        "Thank you for your consideration.\n\nBest,\n[Your name]"
    )
    return f"Application for {title}", body


_EMAIL = re.compile(
    r"\b(?:send|email|submit) (?:us )?(?:your )?(?:(?:cv|résumé|resume|application)"
    r"(?: and (?:a |your )?(?:cv|résumé|resume|cover letter))?)\s+to\s+"
    r"([\w.+-]+@[\w-]+(?:\.[\w-]+)+)\b",
    _I,
)
_EMAIL_STOP = re.compile(
    r"accommodation|disability|accessibility|privacy|do not|don't|never|not accept", _I
)


def application_email(description: str) -> str | None:
    """Адрес, на который работодатель просит прислать резюме (не адрес для спецусловий)."""
    text = description or ""
    for m in _EMAIL.finditer(text):
        context = text[max(0, m.start() - 65) : m.end() + 65]
        if not _EMAIL_STOP.search(context):
            return m.group(1)
    return None


# ==================== Адаптация резюме ====================


@dataclass
class Edit:
    at: int
    before: str
    after: str
    title: str
    evidence: str
    requirement: str | None = None
    highlight: bool = False
    section: str | None = None


_STACK_LINE = re.compile(
    r"^(\s*(?:skills|stack|technologies|навыки|стек|технологии)\s*:\s*)(.+)$", _I
)
_ACHIEVEMENT = re.compile(
    r"^(?:built|developed|implemented|maintained|designed|разработал[аи]?|создал[аи]?|внедрил[аи]?)"
    r"(?:\s|:)",
    _I,
)
_EXPERIENCE_HEADER = re.compile(r"^\s*(?:experience|work experience|опыт(?: работы)?)\s*:?\s*$", _I)


def tailor_edits(fit: Fit, resume_text: str) -> list[Edit]:
    """Правки резюме под вакансию: только перестановки и выделение уже написанного."""
    original = (resume_text or "").split("\n")
    stripped = {line.strip() for line in original}
    evidence_for: dict[str, str] = {}
    for d in fit.details:
        if d.kind not in ("found", "partial"):
            continue
        for line in d.evidence:
            if line in stripped and len(line) <= 240 and not _CONTACT.search(line):
                evidence_for.setdefault(line, d.requirement)

    supported = {label for d in fit.details for label in d.labels}
    skills = [p for label, p in REQUIREMENT_SKILLS if label in supported]
    edits: list[Edit] = []
    for i, line in enumerate(original):
        stack = _STACK_LINE.match(line)
        if stack and skills:
            parts = re.split(r",\s*", stack.group(2))
            first = [p for p in parts if any(s.search(p) for s in skills)]
            ordered = first + [p for p in parts if p not in first]
            if len(parts) >= 2 and parts != ordered:
                edits.append(
                    Edit(
                        i,
                        line,
                        stack.group(1) + ", ".join(ordered),
                        "Поставить релевантные навыки первыми",
                        line.strip(),
                    )
                )
        if i and line.strip() and line.strip() == original[i - 1].strip():
            edits.append(Edit(i, line, "", "Убрать соседний повтор", line.strip()))

    samples = [
        (line, req)
        for line, req in evidence_for.items()
        if re.match(r"^[-•●▪]\s+", line) or _ACHIEVEMENT.match(line)
    ]
    russian = bool(re.search(r"[а-яё]", resume_text or "", _I))
    section = "Релевантный опыт" if russian else "Relevant experience"
    if samples and section not in stripped:
        header = next((i for i, line in enumerate(original) if _EXPERIENCE_HEADER.match(line)), -1)
        if header > 0:
            insert_at = header
        else:
            blank = next((i for i, line in enumerate(original) if i > 0 and not line.strip()), -1)
            insert_at = min(len(original), max(1, blank + 1))
        for line, req in samples[:3]:
            edits.append(
                Edit(
                    insert_at,
                    "",
                    "• " + re.sub(r"^[-•●▪]\s+", "", line),
                    "Выделить релевантный пункт",
                    line,
                    requirement=req,
                    highlight=True,
                    section=section,
                )
            )
    return edits


def apply_edits(resume_text: str, edits: list[Edit]) -> str:
    """Текст резюме с принятыми правками — та же сборка, что в предпросмотре VacPar."""
    original = (resume_text or "").split("\n")
    rows: list[str] = []
    for i, line in enumerate(original):
        inserted = [e for e in edits if e.highlight and e.at == i]
        if inserted:
            rows += ["", inserted[0].section or "", *[e.after for e in inserted], ""]
        replacement = next((e for e in edits if not e.highlight and e.at == i), None)
        if replacement is None:
            rows.append(line)
        elif replacement.after:
            rows.append(replacement.after)
    trailing = [e for e in edits if e.highlight and e.at == len(original)]
    if trailing:
        rows += ["", trailing[0].section or "", *[e.after for e in trailing]]
    return "\n".join(rows)


# ==================== Подборки «Для переезда» и «Валютная удалёнка» ====================

_NOT_FOREIGN = {"RUB", "RUR", "XXX", "XTS"}


def move_axes(mobility: dict) -> list[str]:
    """Оси, по которым работодатель с цитатой обещает поддержку переезда; пусто — если есть запрет."""
    s = relocation_signals(mobility)
    if s.blocked:
        return []
    return [axis for axis, ok in (("visa", s.visa), ("relocation", s.relocation)) if ok]


def fx_currencies(job: JobPosting) -> list[str]:
    """Валюты зарплаты удалённой вакансии (кроме рубля) — для подборки «Валютная удалёнка»."""
    if work_format(job) != "remote":
        return []
    found = {
        str(c.get("currency") or "").strip().upper()
        for c in job.compensation or []
        if isinstance(c, dict) and c.get("kind") in ("salary", "base")
    }
    return sorted(c for c in found if re.fullmatch(r"[A-Z]{3}", c) and c not in _NOT_FOREIGN)


def collection_signals(job: JobPosting) -> dict[str, list[str]]:
    return {
        "move_axes": move_axes(job.mobility or {}),
        "fx_currencies": fx_currencies(job),
        "countries": posting_countries(job),
    }


# ==================== Из чего сложился score ====================

# Подписи бонусов за название — в порядке core.TITLE_BONUS
_TITLE_LABELS = (
    "Python в названии",
    "Backend в названии",
    "AI/LLM в названии",
    "Фреймворк в названии",
    "Интеграции в названии",
    "Senior",
    "Staff/Lead",
    "Platform",
)
_SKILL_POINTS = {label: weight for label, _, weight in core.SKILLS}
_PENALTY_POINTS = {label: weight for label, _, weight in core.PENALTY}


def score_parts(title: str, matched: list[str], warnings: list[str]) -> list[tuple[str, int]]:
    """Слагаемые score VacPar: бонусы за название, найденные навыки, штрафы."""
    t = (title or "").lower()
    parts = [
        (label, weight)
        for label, (pattern, weight) in zip(_TITLE_LABELS, core.TITLE_BONUS.items(), strict=True)
        if re.search(pattern, t)
    ]
    parts += [(label, _SKILL_POINTS[label]) for label in matched if label in _SKILL_POINTS]
    parts += [(label, _PENALTY_POINTS[label]) for label in warnings if label in _PENALTY_POINTS]
    return parts
