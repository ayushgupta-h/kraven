from __future__ import annotations

import re
from typing import Any
from urllib.parse import urlparse

import httpx

from app.discovery.classifier import matches_opportunity_type
from app.guards.robots_check import check_robots_txt, validate_public_url
from app.security.rate_limiter import wait_for_host_slot


def _extract_company_from_url(raw_url: str, title: str) -> str:
    try:
        u = urlparse(raw_url)
        host = (u.hostname or "").replace("www.", "", 1)
        if any(k in host for k in ("greenhouse.io", "lever.co", "ashbyhq.com")):
            segs = [s for s in u.path.split("/") if s]
            if segs:
                return segs[0][0].upper() + segs[0][1:]
        at_m = re.search(r"\bat\s+([A-Z][A-Za-z0-9&.\- ]{1,30})", title, re.IGNORECASE)
        if at_m:
            return at_m.group(1).strip()
        base = host.split(".")[0] if host else "Company"
        return (base[0].upper() + base[1:]) if base else "Company"
    except Exception:
        return "Company"


async def search_internships_via_firecrawl(
    *,
    api_key: str,
    query: str,
    domains: list[str],
    regions: list[str],
    cities: list[str] | None = None,
    opportunity_type: str = "internship",
) -> tuple[list[dict[str, Any]], list[str]]:
    if not api_key:
        return [], ["Firecrawl API key not configured"]

    domain_part = " OR ".join(domains[:2]) if domains else "software AI engineering"
    city_part = " ".join((cities or [])[:3])
    region_part = " ".join(regions[:2]) if regions else "India USA Europe remote"
    geo_part = f"{city_part} {region_part}".strip()
    q = (
        f"{query or ''} {domain_part} full time job openings 2026 {geo_part} apply".strip()
        if opportunity_type == "job"
        else f"{query or ''} {domain_part} internship 2026 {geo_part} apply".strip()
    )

    await wait_for_host_slot("api.firecrawl.dev", 400)
    async with httpx.AsyncClient(timeout=25.0) as client:
        res = await client.post(
            "https://api.firecrawl.dev/v2/search",
            headers={"Content-Type": "application/json", "Authorization": f"Bearer {api_key}"},
            json={
                "query": q,
                "limit": 8,
                "scrapeOptions": {"formats": ["markdown"], "onlyMainContent": True},
            },
        )
    if res.status_code >= 400:
        return [], [f"Firecrawl search HTTP {res.status_code}: {res.text[:160]}"]

    payload = res.json()
    raw_data = payload.get("data")
    rows = raw_data if isinstance(raw_data, list) else (raw_data or {}).get("web", [])
    items: list[dict[str, Any]] = []

    for row in rows:
        url = row.get("url")
        if not url:
            continue
        ok, parsed, _ = validate_public_url(url)
        if not ok or parsed is None:
            continue
        raw_title = row.get("title") or ("Tech Role" if opportunity_type == "job" else "Tech Internship")
        title = re.split(r"\s[|\-–]\s", raw_title)[0].strip()
        content = row.get("markdown") or row.get("description") or ""
        if len(content) < 40:
            continue
        if not matches_opportunity_type(opportunity_type, title, content):
            continue
        items.append(
            {
                "title": title,
                "company": _extract_company_from_url(url, raw_title),
                "sourceName": f"Firecrawl ({parsed.hostname})",
                "sourceType": "firecrawl",
                "sourceUrl": url,
                "applyUrl": url,
                "location": "See posting",
                "rawDescription": content,
                "format": "text",
                "opportunityType": opportunity_type,
            }
        )
    return items, []


async def crawl_career_url_via_firecrawl(
    *,
    api_key: str,
    career_url: str,
    opportunity_type: str = "internship",
) -> tuple[list[dict[str, Any]], str | None]:
    allowed, reason = await check_robots_txt(career_url)
    if not allowed:
        return [], f"Skipped {career_url}: {reason}"
    if not api_key:
        return [], "Firecrawl API key missing for custom URL crawl"

    await wait_for_host_slot("api.firecrawl.dev", 400)
    candidate_urls: list[str] = []
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            map_res = await client.post(
                "https://api.firecrawl.dev/v2/map",
                headers={"Content-Type": "application/json", "Authorization": f"Bearer {api_key}"},
                json={
                    "url": career_url,
                    "search": (
                        "software ai engineer developer jobs careers openings"
                        if opportunity_type == "job"
                        else "intern internship student graduate"
                    ),
                    "limit": 12,
                },
            )
        if map_res.status_code < 400:
            links = map_res.json().get("links") or []
            for entry in links:
                u = entry if isinstance(entry, str) else (entry.get("url") or "")
                if re.search(r"intern|career|job|position|opening|graduate", u, re.IGNORECASE):
                    candidate_urls.append(u)
                if len(candidate_urls) >= 6:
                    break
    except Exception:
        pass
    if not candidate_urls:
        candidate_urls = [career_url]

    items: list[dict[str, Any]] = []
    async with httpx.AsyncClient(timeout=15.0) as client:
        for target_url in candidate_urls:
            try:
                ok, _ = await check_robots_txt(target_url)
                if not ok:
                    continue
                await wait_for_host_slot("api.firecrawl.dev", 350)
                scrape_res = await client.post(
                    "https://api.firecrawl.dev/v2/scrape",
                    headers={"Content-Type": "application/json", "Authorization": f"Bearer {api_key}"},
                    json={"url": target_url, "formats": ["markdown"], "onlyMainContent": True},
                )
                if scrape_res.status_code >= 400:
                    continue
                sdata = scrape_res.json().get("data") or {}
            except Exception:
                continue
            md = sdata.get("markdown") or ""
            meta = sdata.get("metadata") or {}
            meta_title = meta.get("title") or ("Engineering Role" if opportunity_type == "job" else "Internship Role")
            if not md or not matches_opportunity_type(opportunity_type, meta_title, md):
                continue
            source_url = meta.get("sourceURL") or target_url
            items.append(
                {
                    "title": re.split(r"\s[|\-–]\s", meta_title)[0].strip(),
                    "company": _extract_company_from_url(source_url, meta_title),
                    "sourceName": f"Firecrawl ({urlparse(source_url).hostname})",
                    "sourceType": "firecrawl",
                    "sourceUrl": source_url,
                    "applyUrl": source_url,
                    "location": "See posting",
                    "rawDescription": md,
                    "format": "text",
                    "opportunityType": opportunity_type,
                }
            )
    return items, None
