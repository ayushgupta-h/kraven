from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any
from urllib.parse import quote, urlparse

import httpx

from app.discovery.classifier import matches_city_filter, matches_opportunity_type
from app.security.rate_limiter import wait_for_host_slot

_TECH_JOB_TITLE_RX = re.compile(
    r"\b(software|engineer|developer|ai|ml|data|analyst|analytics|bi|research|scientist|security|backend|back[- ]?end|frontend|front[- ]?end|full[- ]?stack|cloud|devops|infra|platform|mlops|llm|systems|mobile|ios|android|architect|sre)\b",
    re.IGNORECASE,
)

DEFAULT_GREENHOUSE_BOARDS = [
    {"token": "cloudflare", "name": "Cloudflare"},
    {"token": "databricks", "name": "Databricks"},
    {"token": "stripe", "name": "Stripe"},
    {"token": "figma", "name": "Figma"},
    {"token": "scaleai", "name": "Scale AI"},
    {"token": "coinbase", "name": "Coinbase"},
    {"token": "anthropic", "name": "Anthropic"},
    {"token": "datadog", "name": "Datadog"},
    {"token": "discord", "name": "Discord"},
    {"token": "duolingo", "name": "Duolingo"},
    {"token": "rubrik", "name": "Rubrik"},
    {"token": "mongodb", "name": "MongoDB"},
    {"token": "okta", "name": "Okta"},
    {"token": "twilio", "name": "Twilio"},
    {"token": "gitlab", "name": "GitLab"},
    {"token": "airbnb", "name": "Airbnb"},
    {"token": "dropbox", "name": "Dropbox"},
    {"token": "pinterest", "name": "Pinterest"},
    {"token": "brex", "name": "Brex"},
    {"token": "vercel", "name": "Vercel"},
]


def _prioritize_by_cities(
    items: list[dict[str, Any]],
    cities: list[str] | None,
    cap: int,
) -> list[dict[str, Any]]:
    if not cities:
        return items[:cap]
    matched: list[dict[str, Any]] = []
    others: list[dict[str, Any]] = []
    for item in items:
        loc = str(item.get("location") or "")
        title = str(item.get("title") or "")
        if any(matches_city_filter(loc, title, c) for c in cities):
            matched.append(item)
        else:
            others.append(item)
    return (matched + others)[:cap]

DEFAULT_LEVER_BOARDS = [
    {"token": "palantir", "name": "Palantir"},
    {"token": "mistral", "name": "Mistral AI"},
    {"token": "cohere", "name": "Cohere"},
    {"token": "plaid", "name": "Plaid"},
    {"token": "spotify", "name": "Spotify"},
]

DEFAULT_ASHBY_BOARDS = [
    {"token": "openai", "name": "OpenAI"},
    {"token": "perplexity", "name": "Perplexity"},
    {"token": "linear", "name": "Linear"},
    {"token": "ramp", "name": "Ramp"},
    {"token": "replit", "name": "Replit"},
    {"token": "elevenlabs", "name": "ElevenLabs"},
    {"token": "runway", "name": "Runway"},
    {"token": "supabase", "name": "Supabase"},
    {"token": "modal", "name": "Modal"},
    {"token": "langchain", "name": "LangChain"},
    {"token": "notion", "name": "Notion"},
    {"token": "pinecone", "name": "Pinecone"},
]


def _should_keep_ats_job(
    opportunity_type: str,
    title: str,
    commitment_or_emp: str,
    description: str,
    query: str | None = None,
) -> bool:
    if not matches_opportunity_type(opportunity_type, f"{title} {commitment_or_emp}", description):
        return False
    if opportunity_type == "job":
        query_tokens = [t for t in (query or "").lower().split() if len(t) >= 3]
        title_lower = title.lower()
        matches_query = bool(query_tokens) and any(tok in title_lower for tok in query_tokens)
        if not _TECH_JOB_TITLE_RX.search(title) and not matches_query:
            return False
    return True


def _format_board_company(token: str) -> str:
    return " ".join(w[0].upper() + w[1:] for w in re.split(r"[-_]", token) if w)


async def fetch_greenhouse_board(
    token: str,
    company_name: str | None = None,
    opportunity_type: str = "internship",
    query: str | None = None,
    cities: list[str] | None = None,
) -> list[dict[str, Any]]:
    await wait_for_host_slot("boards-api.greenhouse.io", 200)
    url = f"https://boards-api.greenhouse.io/v1/boards/{quote(token, safe='')}/jobs?content=true"
    async with httpx.AsyncClient(timeout=10.0) as client:
        res = await client.get(url)
    if res.status_code >= 400:
        return []
    data = res.json()
    results: list[dict[str, Any]] = []
    cap = 18 if opportunity_type == "job" else 1000
    scan_limit = 200 if (cities and opportunity_type == "job") else cap
    for job in data.get("jobs") or []:
        if len(results) >= scan_limit:
            break
        title = job.get("title") or ""
        content = job.get("content") or ""
        if not _should_keep_ats_job(opportunity_type, title, "", content, query):
            continue
        results.append(
            {
                "title": title,
                "company": company_name or _format_board_company(token),
                "sourceName": f"Greenhouse ({company_name or token})",
                "sourceType": "greenhouse",
                "sourceUrl": job.get("absolute_url") or f"https://boards.greenhouse.io/{token}/jobs/{job.get('id')}",
                "applyUrl": job.get("absolute_url"),
                "location": (job.get("location") or {}).get("name") or "Not specified",
                "rawDescription": content or title,
                "format": "html",
                "postedAt": job.get("updated_at"),
                "opportunityType": opportunity_type,
            }
        )
    return _prioritize_by_cities(results, cities, cap)


async def fetch_lever_board(
    token: str,
    company_name: str | None = None,
    opportunity_type: str = "internship",
    query: str | None = None,
    cities: list[str] | None = None,
) -> list[dict[str, Any]]:
    await wait_for_host_slot("api.lever.co", 200)
    url = f"https://api.lever.co/v0/postings/{quote(token, safe='')}?mode=json"
    async with httpx.AsyncClient(timeout=10.0) as client:
        res = await client.get(url)
    if res.status_code >= 400:
        return []
    jobs = res.json()
    if not isinstance(jobs, list):
        return []

    results: list[dict[str, Any]] = []
    cap = 18 if opportunity_type == "job" else 1000
    scan_limit = 200 if (cities and opportunity_type == "job") else cap
    for job in jobs:
        if len(results) >= scan_limit:
            break
        title = job.get("text") or ""
        list_text = "\n".join(f"{l.get('text') or ''}\n{l.get('content') or ''}" for l in (job.get("lists") or []))
        desc = f"{job.get('descriptionPlain') or ''}\n{list_text}"
        cats = job.get("categories") or {}
        commitment = cats.get("commitment") or ""
        if not _should_keep_ats_job(opportunity_type, title, commitment, desc, query):
            continue

        wp = (job.get("workplaceType") or "").lower()
        explicit_wm = "remote" if wp == "remote" else "hybrid" if wp == "hybrid" else "onsite" if wp == "on-site" else None
        created_at = job.get("createdAt")
        posted_at = (
            datetime.fromtimestamp(created_at / 1000.0, tz=timezone.utc).isoformat().replace("+00:00", "Z")
            if isinstance(created_at, (int, float))
            else None
        )
        results.append(
            {
                "title": title,
                "company": company_name or _format_board_company(token),
                "sourceName": f"Lever ({company_name or token})",
                "sourceType": "lever",
                "sourceUrl": job.get("hostedUrl") or f"https://jobs.lever.co/{token}",
                "applyUrl": job.get("applyUrl") or job.get("hostedUrl"),
                "location": cats.get("location") or "Not specified",
                "rawDescription": desc or title,
                "format": "html",
                "explicitWorkMode": explicit_wm,
                "postedAt": posted_at,
                "opportunityType": opportunity_type,
            }
        )
    return _prioritize_by_cities(results, cities, cap)


async def fetch_ashby_board(
    token: str,
    company_name: str | None = None,
    opportunity_type: str = "internship",
    query: str | None = None,
    cities: list[str] | None = None,
) -> list[dict[str, Any]]:
    await wait_for_host_slot("api.ashbyhq.com", 200)
    url = f"https://api.ashbyhq.com/posting-api/job-board/{quote(token, safe='')}"
    async with httpx.AsyncClient(timeout=10.0) as client:
        res = await client.get(url)
    if res.status_code >= 400:
        return []
    data = res.json()

    results: list[dict[str, Any]] = []
    cap = 18 if opportunity_type == "job" else 1000
    scan_limit = 200 if (cities and opportunity_type == "job") else cap
    for job in data.get("jobs") or []:
        if len(results) >= scan_limit:
            break
        title = job.get("title") or ""
        desc = job.get("descriptionPlain") or job.get("descriptionHtml") or ""
        emp = job.get("employmentType") or ""
        if not _should_keep_ats_job(opportunity_type, title, emp, desc, query):
            continue
        is_remote = bool(job.get("isRemote"))
        results.append(
            {
                "title": title,
                "company": company_name or _format_board_company(token),
                "sourceName": f"Ashby ({company_name or token})",
                "sourceType": "ashby",
                "sourceUrl": job.get("jobUrl") or f"https://jobs.ashbyhq.com/{token}",
                "applyUrl": job.get("applyUrl") or job.get("jobUrl"),
                "location": job.get("location") or ("Remote" if is_remote else "Not specified"),
                "rawDescription": job.get("descriptionHtml") or job.get("descriptionPlain") or title,
                "format": "html" if job.get("descriptionHtml") else "text",
                "explicitWorkMode": "remote" if is_remote else None,
                "postedAt": job.get("publishedAt"),
                "opportunityType": opportunity_type,
            }
        )
    return _prioritize_by_cities(results, cities, cap)


async def try_fetch_custom_ats_url(
    raw_url: str,
    opportunity_type: str = "internship",
    query: str | None = None,
    cities: list[str] | None = None,
) -> tuple[bool, list[dict[str, Any]]]:
    try:
        u = urlparse(raw_url)
        host = (u.hostname or "").lower()
        segs = [s for s in u.path.split("/") if s]
        if host in ("boards.greenhouse.io", "job-boards.greenhouse.io") and segs:
            return True, await fetch_greenhouse_board(segs[0], None, opportunity_type, query, cities)
        if host == "jobs.lever.co" and segs:
            return True, await fetch_lever_board(segs[0], None, opportunity_type, query, cities)
        if host == "jobs.ashbyhq.com" and segs:
            return True, await fetch_ashby_board(segs[0], None, opportunity_type, query, cities)
    except Exception:
        pass
    return False, []
