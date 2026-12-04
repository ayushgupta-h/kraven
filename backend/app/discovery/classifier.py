from __future__ import annotations

import email.utils
import re
from datetime import datetime, timezone
from typing import Any

from app.guards.posting_guard import run_posting_guard
from app.profile.profile_service import KNOWN_TECH_SKILLS

_INTERNSHIP_KEYWORDS = re.compile(
    r"\b(intern|internship|co-op|coop|apprentice|apprenticeship|trainee|summer analyst|student researcher|working student|werkstudent|stage|stagiaire|gsoc|outreachy|lfx mentorship|fresher|new grad|entry[- ]level)\b",
    re.IGNORECASE,
)

_STRICT_INTERN_TITLE_RX = re.compile(
    r"\b(intern|internship|co-op|coop|apprentice|apprenticeship|trainee|summer analyst|student researcher|working student|werkstudent|stage|stagiaire|gsoc|outreachy|lfx mentorship)\b",
    re.IGNORECASE,
)

_CLOSED_PATTERNS = [
    re.compile(r"no longer accepting applications", re.IGNORECASE),
    re.compile(r"this (job|position|role|internship) has (been )?(closed|filled|expired)", re.IGNORECASE),
    re.compile(r"applications? (are|is) closed", re.IGNORECASE),
    re.compile(r"position filled", re.IGNORECASE),
]

_NON_TECH_TITLE_RX = re.compile(
    r"\b(people team|human resources|\bhr\b|recruit(?:er|ing)|talent|sales|account executive|legal|counsel|accounting|accountant|payroll|marketing|communications|public relations|brand|policy|operations coordinator)\b",
    re.IGNORECASE,
)

_INDIA_RX = re.compile(
    r"\b(india|bengaluru|bangalore|hyderabad|pune|mumbai|delhi|ncr|noida|gurgaon|gurugram|chennai|kolkata|ahmedabad)\b",
    re.IGNORECASE,
)
_USA_RX = re.compile(
    r"\b(usa|u\.s\.a\.|united states|u\.s\.|san francisco|new york|nyc|seattle|austin|boston|california|texas|washington|chicago|bay area|mountain view|palo alto|menlo park|los angeles|atlanta|denver|redmond)\b|,\s*(ca|ny|tx|wa|ma|il|co|ga|va|nc|nj|pa|fl|or)\b",
    re.IGNORECASE,
)
_EUROPE_RX = re.compile(
    r"\b(europe|emea|uk|u\.k\.|united kingdom|london|lisbon|portugal|belgrade|serbia|germany|berlin|munich|france|paris|netherlands|amsterdam|switzerland|zurich|ireland|dublin|spain|madrid|barcelona|poland|warsaw|sweden|stockholm|denmark|copenhagen|austria|vienna|italy|milan|finland|helsinki|norway|oslo|belgium|brussels|prague|czech)\b|,\s*(uk|pt|de|fr|nl|ch|ie|es|pl|se|dk)\b",
    re.IGNORECASE,
)

CITY_ALIASES: dict[str, tuple[str, ...]] = {
    "Bangalore": ("bangalore", "bengaluru", "blr"),
    "Hyderabad": ("hyderabad",),
    "Mumbai": ("mumbai", "bombay", "navi mumbai"),
    "Pune": ("pune",),
    "Delhi NCR": ("delhi", "new delhi", "gurgaon", "gurugram", "noida", "ncr"),
    "Chennai": ("chennai", "madras"),
    "Kolkata": ("kolkata", "calcutta"),
    "San Francisco": ("san francisco", "bay area", "palo alto", "mountain view", "menlo park", "sf"),
    "New York": ("new york", "nyc", "manhattan", "brooklyn"),
    "Seattle": ("seattle", "bellevue", "redmond"),
    "Austin": ("austin",),
    "Boston": ("boston", "cambridge, ma"),
    "Chicago": ("chicago",),
    "Washington, D.C.": ("washington, d.c.", "washington, dc", "washington dc"),
    "Los Angeles": ("los angeles",),
    "London": ("london",),
    "Berlin": ("berlin",),
    "Paris": ("paris",),
    "Amsterdam": ("amsterdam",),
    "Dublin": ("dublin",),
    "Munich": ("munich", "münchen"),
    "Zurich": ("zurich", "zürich"),
    "Lisbon": ("lisbon",),
    "Singapore": ("singapore",),
    "Toronto": ("toronto",),
    "Vancouver": ("vancouver",),
    "Sydney": ("sydney",),
    "Tokyo": ("tokyo",),
    "Seoul": ("seoul",),
    "Dubai": ("dubai",),
}


def expand_city_terms(city_query: str) -> list[str]:
    low = (city_query or "").strip().lower()
    if not low:
        return []
    for canonical, aliases in CITY_ALIASES.items():
        if low == canonical.lower() or low in aliases:
            terms = [canonical.lower(), *aliases]
            return list(dict.fromkeys(terms))
    return [low]


def _term_in_text(term: str, haystack: str) -> bool:
    if len(term) <= 3:
        return bool(re.search(rf"\b{re.escape(term)}\b", haystack))
    return term in haystack


def matches_city_filter(location: str, title: str, city_query: str) -> bool:
    terms = expand_city_terms(city_query)
    if not terms:
        return True
    hay = f"{location or ''} {title or ''}".lower()
    return any(_term_in_text(term, hay) for term in terms)


def extract_known_cities(items: list[dict[str, Any]]) -> list[str]:
    counts: dict[str, int] = {}
    for item in items:
        loc = str(item.get("location") or "")
        title = str(item.get("title") or "")
        hay = f"{loc} {title}".lower()
        for canonical, aliases in CITY_ALIASES.items():
            if any(_term_in_text(alias, hay) for alias in aliases):
                counts[canonical] = counts.get(canonical, 0) + 1
    return [city for city, _ in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))]


def is_internship_candidate(title: str, description: str) -> bool:
    if _INTERNSHIP_KEYWORDS.search(title or ""):
        return True
    snippet = (description or "")[:1800]
    return bool(
        re.search(
            r"\b(internship|summer intern|co-op program|currently enrolled|pursuing (a )?(bachelor|master|b\.tech|m\.tech|phd))\b",
            snippet,
            re.IGNORECASE,
        )
    )


def is_job_candidate(title: str, description: str) -> bool:
    clean_title = (title or "").strip()
    if len(clean_title) < 3:
        return False
    if _STRICT_INTERN_TITLE_RX.search(clean_title):
        return False
    if re.search(r"\b(summer internship|internship program|co-op program)\b", (description or "")[:600], re.IGNORECASE):
        return False
    return True


def matches_opportunity_type(opportunity_type: str, title: str, description: str) -> bool:
    if opportunity_type == "job":
        return is_job_candidate(title, description)
    return is_internship_candidate(title, description)


def classify_domains(title: str, description: str) -> list[str]:
    title_lower = (title or "").lower()
    is_explicit_non_tech = bool(_NON_TECH_TITLE_RX.search(title_lower)) and not bool(
        re.search(
            r"\b(software|engineer|developer|ai|ml|data|research|scientist|security|full[- ]?stack|backend|frontend)\b",
            title_lower,
            re.IGNORECASE,
        )
    )
    if is_explicit_non_tech:
        return ["Other Tech"]

    hay = f"{title}\n{(description or '')[:2200]}".lower()
    tags: list[str] = []

    if re.search(r"\b(gen\s*ai|generative ai|llm|large language model|rag|langchain|langgraph|prompt engineer|diffusion|agentic)\b", hay):
        tags.append("Generative AI")
    if re.search(
        r"\b(machine learning|deep learning|pytorch|tensorflow|nlp|computer vision|neural network|reinforcement learning|ai engineer|ml engineer|artificial intelligence)\b",
        hay,
    ) or re.search(r"\b(ai|ml)\b", title_lower):
        tags.append("AI/ML Engineering")
    if re.search(
        r"\b(data\s+scien\w*|data\s+analy\w*|analytics\s+engineer|business\s+intelligence|bi\s+analyst|applied\s+data|data\s+research\w*|quantitative\s+(?:analyst|researcher)|pandas|scikit[- ]?learn|tableau|power\s*bi|looker|statistic\w*|etl|data\s+engineer\w*|dbt)\b",
        hay,
    ):
        tags.append("Data Science")
    if re.search(r"\b(full[- ]?stack|next\.js|mern|react.*node|frontend.*backend)\b", hay):
        tags.append("Full-Stack Development")
    if re.search(r"\b(backend|back[- ]end|microservice|fastapi|django|spring boot|distributed systems|postgresql|redis)\b", hay):
        tags.append("Backend Engineering")
    if re.search(r"\b(research intern|research scientist|arxiv|publications|phd|fellowship)\b", hay):
        tags.append("Research Internships")
    if re.search(r"\b(open[- ]?source|gsoc|google summer of code|lfx|outreachy|cncf|apache|mozilla)\b", hay):
        tags.append("Open-Source Internships")
    if re.search(
        r"\b(software engineer|software developer|\bswe\b|\bsde\b|frontend|front[- ]end|react|typescript|mobile|ios|android)\b",
        hay,
    ) or re.search(r"\b(software|engineer|developer)\b", title_lower):
        tags.append("Software Development")

    if not tags:
        tags.append("Other Tech")
    return list(dict.fromkeys(tags))


def classify_work_mode(location: str, text: str, explicit: str | None = None) -> str:
    if explicit:
        return explicit
    hay = f"{location} {(text or '')[:1200]}".lower()
    if re.search(r"\bhybrid\b", hay):
        return "hybrid"
    if re.search(r"\b(remote|work from home|wfh|distributed|anywhere)\b", hay):
        return "remote"
    return "onsite"


def classify_region(location: str, text: str, title: str = "") -> str:
    primary = f"{title} {location}"
    if _INDIA_RX.search(primary):
        return "India"
    if _USA_RX.search(primary):
        return "USA"
    if _EUROPE_RX.search(primary):
        return "Europe"

    fallback = (text or "")[:800]
    if _INDIA_RX.search(fallback):
        return "India"
    if _USA_RX.search(fallback):
        return "USA"
    if _EUROPE_RX.search(fallback):
        return "Europe"
    return "Global"


def _parse_amount(raw: str | None) -> float | None:
    if not raw:
        return None
    cleaned = raw.replace(",", "").strip()
    if not cleaned:
        return None
    try:
        return float(cleaned)
    except ValueError:
        return None


def extract_stipend(text: str, explicit: str | None = None) -> dict[str, Any]:
    source = f"{explicit or ''}\n{(text or '')[:3000]}"
    if re.search(r"\bunpaid\b|\bno compensation\b|\bvolunteer\b", source, re.IGNORECASE):
        return {"isPaid": "unpaid", "stipendMin": 0.0, "stipendMax": 0.0, "stipendCurrency": "", "stipendText": "Unpaid"}

    inr_m = re.search(
        r"(?:₹|INR|Rs\.?)\s*(\d[\d,]*)(?:\s*(?:[-–]|\bto\b)\s*(?:₹|INR|Rs\.?)?\s*(\d[\d,]*))?(?:\s*/?\s*(?:mo|month|m|week))?",
        source,
        re.IGNORECASE,
    )
    if inr_m:
        s_min = _parse_amount(inr_m.group(1))
        if s_min is not None:
            s_max = _parse_amount(inr_m.group(2)) or s_min
            return {
                "isPaid": "paid",
                "stipendMin": s_min,
                "stipendMax": s_max,
                "stipendCurrency": "INR",
                "stipendText": inr_m.group(0).strip(),
            }

    usd_m = re.search(
        r"\$\s*(\d[\d,]*(?:\.\d+)?)\s*(k)?(?:\s*(?:[-–]|\bto\b)\s*\$?\s*(\d[\d,]*(?:\.\d+)?)\s*(k)?)?(?:\s*/?\s*(?:hr|hour|wk|week|mo|month|yr|year))?",
        source,
        re.IGNORECASE,
    )
    if usd_m:
        raw_min = _parse_amount(usd_m.group(1))
        if raw_min is not None:
            mult1 = 1000.0 if usd_m.group(2) else 1.0
            mult2 = 1000.0 if usd_m.group(4) else 1.0
            s_min = raw_min * mult1
            raw_max = _parse_amount(usd_m.group(3))
            s_max = raw_max * mult2 if raw_max is not None else s_min
            if s_min >= 10:
                return {
                    "isPaid": "paid",
                    "stipendMin": s_min,
                    "stipendMax": s_max,
                    "stipendCurrency": "USD",
                    "stipendText": usd_m.group(0).strip(),
                }

    eur_m = re.search(
        r"(?:€|EUR|£|GBP)\s*(\d[\d,]*)(?:\s*(?:[-–]|\bto\b)\s*(\d[\d,]*))?(?:\s*/?\s*(?:hr|hour|mo|month|yr|year))?",
        source,
        re.IGNORECASE,
    )
    if eur_m:
        s_min = _parse_amount(eur_m.group(1))
        if s_min is not None:
            s_max = _parse_amount(eur_m.group(2)) or s_min
            cur = "GBP" if re.search(r"£|GBP", eur_m.group(0), re.IGNORECASE) else "EUR"
            return {
                "isPaid": "paid",
                "stipendMin": s_min,
                "stipendMax": s_max,
                "stipendCurrency": cur,
                "stipendText": eur_m.group(0).strip(),
            }

    if re.search(r"\b(paid internship|competitive stipend|monthly stipend|salary|compensation)\b", source, re.IGNORECASE):
        return {
            "isPaid": "paid",
            "stipendMin": None,
            "stipendMax": None,
            "stipendCurrency": "",
            "stipendText": "Paid (amount not specified)",
        }

    return {
        "isPaid": "unspecified",
        "stipendMin": None,
        "stipendMax": None,
        "stipendCurrency": "",
        "stipendText": "Not specified",
    }


def extract_duration(text: str, opportunity_type: str = "internship") -> str:
    m = re.search(
        r"\b(\d{1,2}\s*(?:-|to)\s*\d{1,2}\s*(?:weeks?|months?)|\d{1,2}\s*(?:weeks?|months?)|summer\s+202\d|fall\s+202\d|spring\s+202\d|winter\s+202\d)\b",
        text or "",
        re.IGNORECASE,
    )
    if m:
        return m.group(0).strip()
    return "Full-Time" if opportunity_type == "job" else "Not specified"


def extract_experience_level(title: str, text: str, opportunity_type: str = "internship") -> str:
    hay = f"{title}\n{(text or '')[:1500]}".lower()
    if opportunity_type == "job":
        if re.search(r"\b(senior|sr\.|staff|principal|lead|architect|distinguished)\b", hay):
            return "Senior / Staff"
        if re.search(r"\b(phd|research scientist|postdoc)\b", hay):
            return "Research / PhD"
        if re.search(r"\b(junior|jr\.|entry[- ]level|associate|new grad|0[-–]2 years)\b", hay):
            return "Entry / Junior"
        if re.search(r"\b(mid[- ]level|engineer ii|sde ii|swe ii|2\+|3\+|4\+\s*years)\b", hay):
            return "Mid-Level"
        return "Full-Time / Mid-Level"

    if re.search(r"\b(phd|doctoral)\b", hay):
        return "Graduate / PhD"
    if re.search(r"\b(master|ms|m\.tech|m\.sc)\b", hay):
        return "Graduate / Masters"
    if re.search(r"\b(fresher|new grad|graduate trainee|0[-–]1 year)\b", hay):
        return "Fresher / New Grad"
    if re.search(r"\b(undergrad|bachelor|b\.tech|b\.e\.|student|currently enrolled)\b", hay):
        return "Student / Undergrad"
    return "Student / Fresher"


def _parse_flexible_date(raw_date: str) -> str | None:
    s = raw_date.strip()
    if re.match(r"^\d{4}-\d{2}-\d{2}$", s):
        return s
    for fmt in ("%B %d, %Y", "%B %d %Y", "%b %d, %Y", "%b %d %Y", "%d %B %Y", "%d %b %Y"):
        try:
            return datetime.strptime(s, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    try:
        dt = email.utils.parsedate_to_datetime(s)
        return dt.strftime("%Y-%m-%d")
    except Exception:
        return None


def extract_deadline(text: str, explicit: str | None = None) -> str | None:
    if explicit and re.match(r"^\d{4}-\d{2}-\d{2}$", explicit):
        return explicit
    m = re.search(
        r"(?:application\s+deadline|apply\s+by|closing\s+date|deadline|closes\s+on)[:\s-]*([A-Za-z]+\s+\d{1,2},?\s+202\d|\d{4}-\d{2}-\d{2}|\d{1,2}\s+[A-Za-z]+\s+202\d)",
        text or "",
        re.IGNORECASE,
    )
    if not m:
        return None
    return _parse_flexible_date(m.group(1))


def extract_contact_email(text: str) -> str:
    m = re.search(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b", text or "")
    if not m:
        return ""
    found = m.group(0)
    if re.search(r"example\.com|noreply|no-reply|sentry\.io", found, re.IGNORECASE):
        return ""
    return found


def extract_eligibility_notes(text: str) -> tuple[str, str]:
    sentences = [
        s.strip()
        for s in re.split(r"(?<=[.!?])\s+|\n+", text or "")
        if 15 < len(s.strip()) < 280
    ]
    elig = [
        s
        for s in sentences
        if re.search(
            r"\b(authorized to work|work authorization|visa|sponsorship|citizen|permanent resident|eligible|must reside)\b",
            s,
            re.IGNORECASE,
        )
    ]
    acad = [
        s
        for s in sentences
        if re.search(
            r"\b(currently enrolled|pursuing|bachelor|master|phd|graduating|graduation|202[5-9]|final year|penultimate|cgpa|gpa)\b",
            s,
            re.IGNORECASE,
        )
    ]
    return (
        " ".join(elig[:2]) or "Not specified in posting",
        " ".join(acad[:2]) or "Not specified in posting",
    )


def extract_required_skills(title: str, text: str) -> list[str]:
    hay = f"{title}\n{(text or '')[:4500]}".lower()
    matched = [
        skill
        for skill in KNOWN_TECH_SKILLS
        if re.search(rf"(?:^|[^a-z0-9]){re.escape(skill.lower())}(?:$|[^a-z0-9])", hay, re.IGNORECASE)
    ]
    return list(dict.fromkeys(matched))[:18]


def classify_raw_internship(raw: dict[str, Any], default_type: str = "internship") -> dict[str, Any]:
    opportunity_type = raw.get("opportunityType") or default_type
    guard = run_posting_guard(raw.get("rawDescription", ""), raw.get("format", "text"))
    cleaned = guard.cleanedText
    location = (raw.get("location") or "").strip() or "Not specified"
    deadline = extract_deadline(cleaned, raw.get("explicitDeadline"))

    is_closed = any(rx.search(cleaned) for rx in _CLOSED_PATTERNS)
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    is_past = deadline is not None and deadline < today
    is_accepting = (not is_closed) and (not is_past) and (guard.verdict != "refused")
    status = "active" if is_accepting else "expired"

    stipend = extract_stipend(cleaned, raw.get("explicitStipend"))
    elig_notes, acad_req = extract_eligibility_notes(cleaned)

    return {
        "opportunityType": opportunity_type,
        "title": str(raw.get("title") or "").strip()[:180],
        "company": str(raw.get("company") or "").strip()[:120] or "Unknown Company",
        "sourceName": raw.get("sourceName") or "",
        "sourceType": raw.get("sourceType") or "",
        "sourceUrl": raw.get("sourceUrl") or "",
        "applyUrl": raw.get("applyUrl") or raw.get("sourceUrl") or "",
        "domainTags": classify_domains(str(raw.get("title") or ""), cleaned),
        "workMode": classify_work_mode(location, cleaned, raw.get("explicitWorkMode")),
        "region": classify_region(location, cleaned, str(raw.get("title") or "")),
        "location": location,
        "isPaid": stipend["isPaid"],
        "stipendMin": stipend["stipendMin"],
        "stipendMax": stipend["stipendMax"],
        "stipendCurrency": stipend["stipendCurrency"],
        "stipendText": stipend["stipendText"],
        "duration": extract_duration(cleaned, opportunity_type),
        "requiredSkills": extract_required_skills(str(raw.get("title") or ""), cleaned),
        "experienceLevel": extract_experience_level(str(raw.get("title") or ""), cleaned, opportunity_type),
        "eligibilityNotes": elig_notes,
        "academicRequirement": acad_req,
        "deadline": deadline,
        "isAcceptingApplications": is_accepting,
        "status": status,
        "guardVerdict": guard.verdict,
        "guardFlags": guard.flags,
        "cleanedDescription": cleaned[:15000],
        "contactEmail": extract_contact_email(cleaned),
    }
