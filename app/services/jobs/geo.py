"""Страны вакансии (ISO 3166-1 alpha-2) по локации и регионам сбора — для карты и фильтра.

VacPar делит вакансии только на крупные регионы (us, eu, ca, cis…); карте нужны страны.
Локации у площадок разные («US-CA-Menlo Park», «CZE - Central Bohemian - Prague»,
«г Москва, Russia»), поэтому ищем названия стран, их коды и крупные города.
"""

import re

from app.db.models.jobs import JobPosting

# Регион сбора VacPar, который однозначно задаёт страну
_REGION_CODE = {
    "us": "US",
    "ca": "CA",
    "ru": "RU",
    "ge": "GE",
    "kz": "KZ",
    "am": "AM",
    "ae": "AE",
    "cy": "CY",
    "vn": "VN",
}

# Без учёта регистра: названия стран (англ./рус.), коды ISO-3 в начале локации, города
_NAMES: dict[str, str] = {
    "GB": r"united kingdom|great britain|england|scotland|(?<!south )wales|northern ireland|london|"
    r"manchester|edinburgh|glasgow|bristol|leeds|oxford|cardiff|belfast|birmingham,? (?:uk|england)|"
    r"великобритани|лондон",
    "DE": r"germany|deutschland|berlin|munich|münchen|hamburg|frankfurt|cologne|köln|stuttgart|"
    r"freiburg|sindelfingen|düsseldorf|dusseldorf|германи|берлин|мюнхен",
    "FR": r"france|paris|lyon|nantes|marseille|toulouse|bordeaux|lille|франци|париж",
    "ES": r"spain|españa|madrid|barcelona|valencia|malaga|málaga|испани|мадрид|барселон",
    "NL": r"netherlands|holland|amsterdam|rotterdam|utrecht|eindhoven|the hague|нидерланд|амстердам",
    "PL": r"poland|polska|warsaw|warszawa|krak[oó]w|wroc[łl]aw|gda[ńn]sk|pozna[ńn]|katowice|"
    r"польш|варшав",
    "IE": r"ireland|galway|limerick|cork|leixlip|ирланди",
    "PT": r"portugal|lisbon|lisboa|porto|braga|португали|лиссабон",
    "FI": r"finland|helsinki|espoo|tampere|финлянди|хельсинки",
    "SE": r"sweden|stockholm|gothenburg|göteborg|malmö|швеци|стокгольм",
    "AU": r"australia|sydney|melbourne|brisbane|perth|canberra|австрали",
    "IN": r"india|bengaluru|bangalore|mumbai|delhi|pune|hyderabad|chennai|gurgaon|gurugram|"
    r"noida|maharashtra|индия|индии",
    "UA": r"ukraine|kyiv|kiev|kharkiv|lviv|odesa|dnipro|украин|киев",
    "RS": r"serbia|belgrade|novi sad|серби|белград",
    "CZ": r"czech|czechia|prague|praha|brno|чехи|праг",
    "SG": r"singapore|сингапур",
    "JP": r"japan|tokyo|osaka|kyoto|япони|токио",
    "KR": r"south korea|korea|seoul|корея|сеул",
    "CN": r"china|beijing|shanghai|shenzhen|hangzhou|guangzhou|китай|пекин|шанхай",
    "TW": r"taiwan|taipei|тайван",
    "HK": r"hong kong|гонконг",
    "BE": r"belgium|brussels|antwerp|ghent|beerse|бельги|брюссел",
    "CH": r"switzerland|zurich|zürich|geneva|lausanne|basel|bern|швейцари|цюрих",
    "AT": r"austria|vienna|wien|linz|graz|австри|вена",
    "IT": r"italy|milan|milano|rome|roma|turin|torino|bologna|итали|милан|рим",
    "DK": r"denmark|copenhagen|aarhus|дани|копенгаген",
    "NO": r"norway|oslo|bergen|норвеги|осло",
    "IS": r"iceland|reykjavik|исланди",
    "EE": r"estonia|tallinn|tartu|эстони|таллин",
    "LV": r"latvia|riga|латви|рига",
    "LT": r"lithuania|vilnius|kaunas|литв|вильнюс",
    "HU": r"hungary|budapest|венгри|будапешт",
    "RO": r"romania|bucharest|cluj|iasi|румыни|бухарест",
    "BG": r"bulgaria|sofia|plovdiv|болгари|софия",
    "GR": r"greece|athens|thessaloniki|греци|афин",
    "HR": r"croatia|zagreb|хорвати|загреб",
    "SI": r"slovenia|ljubljana|словени",
    "SK": r"slovakia|bratislava|словаки",
    "BA": r"bosnia|sarajevo|босни",
    "ME": r"montenegro|podgorica|budva|черногори",
    "MK": r"north macedonia|macedonia|skopje|македони",
    "AL": r"albania|tirana|албани",
    "MD": r"moldova|chi[sș]in[aă]u|молдов|кишин[её]в",
    "LU": r"luxembourg|люксембург",
    "MT": r"malta|valletta|мальт",
    "BY": r"belarus|minsk|беларус|белорусси|минск",
    "UZ": r"uzbekistan|tashkent|узбекистан|ташкент",
    "KG": r"kyrgyzstan|bishkek|киргиз|кыргыз|бишкек",
    "AZ": r"azerbaijan|baku|азербайджан|баку",
    "TR": r"turkey|türkiye|istanbul|ankara|izmir|турци|стамбул",
    "IL": r"israel|tel aviv|jerusalem|haifa|израил|тель-авив",
    "SA": r"saudi arabia|riyadh|jeddah|саудовск",
    "QA": r"qatar|doha|катар",
    "EG": r"egypt|cairo|египет",
    "ZA": r"south africa|cape town|johannesburg|юар",
    "NG": r"nigeria|lagos|нигери",
    "KE": r"kenya|nairobi|кени",
    "BR": r"brazil|brasil|são paulo|sao paulo|rio de janeiro|бразили",
    "MX": r"(?<!new )mexico|méxico|guadalajara|monterrey|мексик",
    "AR": r"argentina|buenos aires|аргентин",
    "CO": r"colombia|bogot[aá]|medell[ií]n|колумби",
    "CL": r"chile|santiago|чили",
    "PE": r"peru|lima|перу",
    "UY": r"uruguay|montevideo|уругвай",
    "CR": r"costa rica|коста-рик",
    "NZ": r"new zealand|auckland|wellington|новая зеландия",
    "PH": r"philippines|manila|филиппин",
    "ID": r"indonesia|jakarta|bali|индонези",
    "MY": r"malaysia|kuala lumpur|малайзи",
    "TH": r"thailand|bangkok|phuket|таиланд|бангкок|пхукет",
    "PK": r"pakistan|karachi|lahore|islamabad|пакистан",
    "BD": r"bangladesh|dhaka|бангладеш",
    "LK": r"sri lanka|colombo|шри-ланк",
    # Страны, которые VacPar определяет регионом, — на случай локации без региона
    "US": r"united states|u\.s\.a\.?|new york|nyc|san francisco|seattle|austin|boston|chicago|"
    r"los angeles|denver|atlanta|miami|palo alto|mountain view|sunnyvale|san jose|san mateo|"
    r"menlo park|bellevue|dallas|houston|philadelphia|washington,? d\.?c|сша",
    "CA": r"canada|ontario|qu[eé]bec|british columbia|alberta|toronto|montr[eé]al|ottawa|"
    r"calgary|edmonton|winnipeg|burnaby|mississauga|waterloo|vancouver(?!\s*,?\s+(?:wa|washington)\b)|"
    r"канад|торонто",
    "RU": r"russia|russian federation|moscow|saint petersburg|st\.? petersburg|росси|москв|"
    r"санкт-петербург|новосибирск|екатеринбург|казань",
    "GE": r"tbilisi|batumi|грузи|тбилиси|батуми",
    "KZ": r"kazakhstan|almaty|astana|казахстан|алматы|астана",
    "AM": r"armenia|yerevan|армени|ереван",
    "AE": r"united arab emirates|uae|dubai|abu dhabi|оаэ|дубай",
    "CY": r"cyprus|limassol|nicosia|larnaca|paphos|кипр|лимасол",
    "VN": r"viet\s?nam|việt nam|hanoi|ho chi minh|hồ chí minh|saigon|da nang|вьетнам|ханой",
}


def _alternatives(pattern: str) -> list[str]:
    """Варианты верхнего уровня (``a|b(?:c|d)|e`` → ``a``, ``b(?:c|d)``, ``e``)."""
    parts, depth, start = [], 0, 0
    for i, ch in enumerate(pattern):
        if ch == "(" and pattern[i - 1 : i] != "\\":
            depth += 1
        elif ch == ")" and pattern[i - 1 : i] != "\\":
            depth -= 1
        elif ch == "|" and depth == 0:
            parts.append(pattern[start:i])
            start = i + 1
    return [*parts, pattern[start:]]


def _compile(pattern: str) -> re.Pattern[str]:
    # Русские названия даны основой («германи»): окончание любое. Латиница — целым словом.
    parts = [f"{p}\\w*" if re.search("[а-яё]", p, re.I) else p for p in _alternatives(pattern)]
    return re.compile(rf"(?<!\w)(?:{'|'.join(parts)})(?!\w)", re.I)


_PATTERNS = {code: _compile(pattern) for code, pattern in _NAMES.items()}
# С учётом регистра: короткие коды в локации («Remote - US», «London, UK», «CA-Toronto»)
_CODES = {
    "US": re.compile(r"\b(?:US|USA)\b|^US-|\bUS-[A-Z]{2}-"),
    "GB": re.compile(r"\bUK\b"),
    "CA": re.compile(r"^CA-|,\s*(?:ON|BC|QC|AB)\b"),
    "PL": re.compile(r"^PL-"),
    "CZ": re.compile(r"^CZE\b"),
    "CH": re.compile(r"^CH-"),
    "IN": re.compile(r"^IN-"),
}
# Штаты США после запятой: «Charlotte, NC», «McLean, VA»
_US_STATE = re.compile(
    r",\s*(?:AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|"
    r"NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)\b"
)
# Американские Дублин, Кембридж и штат Джорджия не должны давать Ирландию, Англию и Грузию
_US_HOMONYMS = re.compile(
    r"\bUS-(?:MA-Cambridge|CA-Dublin)\b|"
    r"\b(?:cambridge|dublin)[\s,(-]+(?:united states|usa|us|massachusetts|ma|california|ca)\b|"
    r"\bgeorgia,?\s+(?:usa|us|united states)\b",
    re.I,
)
_DUBLIN = re.compile(r"\bdublin\b", re.I)


def country_codes(location: str, regions: list[str] | None = None) -> list[str]:
    """Коды стран из локации и регионов сбора, по алфавиту."""
    found = {_REGION_CODE[r] for r in regions or [] if r in _REGION_CODE}
    loc = location or ""
    if _US_HOMONYMS.search(loc):
        found.add("US")
    clean = _US_HOMONYMS.sub("", loc)
    for code, pattern in _PATTERNS.items():
        if pattern.search(clean):
            found.add(code)
    for code, pattern in _CODES.items():
        if pattern.search(clean):
            found.add(code)
    if _US_STATE.search(clean):
        found.add("US")
    if _DUBLIN.search(clean):
        found.add("IE")
    return sorted(found)


def posting_countries(job: JobPosting) -> list[str]:
    return country_codes(job.location, job.regions)
