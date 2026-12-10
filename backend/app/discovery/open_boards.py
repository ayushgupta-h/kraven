from __future__ import annotations

import re
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Any
from urllib.parse import quote, urlparse

import httpx

from app.discovery.classifier import matches_opportunity_type
from app.guards.robots_check import check_robots_txt, validate_public_url
from app.security.rate_limiter import wait_for_host_slot

_TECH_TITLE_RX = re.compile(
    r"\b(software|engineer|developer|ai|ml|data|analyst|analytics|bi|research|scientist|security|backend|back[- ]?end|frontend|front[- ]?end|full[- ]?stack|cloud|devops|infra|platform|mlops|llm|systems|mobile|ios|android|architect|sre|intern|internship|co-op)\b",
    re.IGNORECASE,
)


def _format_salary_range(min_val: Any, max_val: Any, currency: str = "USD") -> str | None:
    try:
        lo = float(min_val) if min_val not in (None, "", 0) else 0.0
        hi = float(max_val) if max_val not in (None, "", 0) else 0.0
    except (TypeError, ValueError):
        return None
    if lo <= 0 and hi <= 0:
        return None
    cur = (currency or "USD").strip().upper()
    if lo > 0 and hi > 0 and hi > lo:
        return f"{cur} {int(lo):,} - {int(hi):,}"
    val = int(hi or lo)
    return f"{cur} {val:,}"


async def fetch_remotive_internships(
    query: str,
    opportunity_type: str = "internship",
) -> list[dict[str, Any]]:
    await wait_for_host_slot("remotive.com", 350)
    if opportunity_type == "job":
        search = query.strip() or "software engineer"
    else:
        search = f"intern {query}" if query else "intern"
    url = f"https://remotive.com/api/remote-jobs?search={quote(search)}&limit=30"
    async with httpx.AsyncClient(timeout=10.0) as client:
        res = await client.get(url)
    if res.status_code >= 400:
        return []
    data = res.json()

    out: list[dict[str, Any]] = []
    for job in data.get("jobs") or []:
        title = job.get("title") or ""
        desc = job.get("description") or ""
        if not matches_opportunity_type(opportunity_type, f"{title} {job.get('job_type') or ''}", desc):
            continue
        out.append(
            {
                "title": title,
                "company": job.get("company_name") or "Remote Company",
                "sourceName": "Remotive",
                "sourceType": "remotive",
                "sourceUrl": job.get("url") or "https://remotive.com",
                "applyUrl": job.get("url"),
                "location": job.get("candidate_required_location") or "Remote",
                "rawDescription": desc or title,
                "format": "html",
                "explicitWorkMode": "remote",
                "explicitStipend": job.get("salary") or None,
                "postedAt": job.get("publication_date"),
                "opportunityType": opportunity_type,
            }
        )
    return out


async def fetch_arbeitnow_internships(opportunity_type: str = "internship") -> list[dict[str, Any]]:
    await wait_for_host_slot("arbeitnow.com", 350)
    out: list[dict[str, Any]] = []
    cap = 35 if opportunity_type == "job" else 1000

    async with httpx.AsyncClient(timeout=10.0) as client:
        for page in (1, 2):
            if len(out) >= cap:
                break
            res = await client.get(f"https://www.arbeitnow.com/api/job-board-api?page={page}")
            if res.status_code >= 400:
                break
            data = res.json()
            for job in data.get("data") or []:
                if len(out) >= cap:
                    break
                title = job.get("title") or ""
                desc = job.get("description") or ""
                jt = " ".join(job.get("job_types") or [])
                if not matches_opportunity_type(opportunity_type, f"{title} {jt}", desc):
                    continue
                is_remote = bool(job.get("remote"))
                created_at = job.get("created_at")
                posted_at = (
                    datetime.fromtimestamp(created_at, tz=timezone.utc).isoformat().replace("+00:00", "Z")
                    if isinstance(created_at, (int, float))
                    else None
                )
                out.append(
                    {
                        "title": title,
                        "company": job.get("company_name") or "European Tech",
                        "sourceName": "Arbeitnow",
                        "sourceType": "arbeitnow",
                        "sourceUrl": job.get("url") or "https://www.arbeitnow.com",
                        "applyUrl": job.get("url"),
                        "location": job.get("location") or ("Remote (Europe)" if is_remote else "Europe"),
                        "rawDescription": desc or title,
                        "format": "html",
                        "explicitWorkMode": "remote" if is_remote else None,
                        "postedAt": posted_at,
                        "opportunityType": opportunity_type,
                    }
                )
    return out


async def fetch_himalayas_opportunities(
    query: str = "",
    opportunity_type: str = "internship",
) -> list[dict[str, Any]]:
    await wait_for_host_slot("himalayas.app", 350)
    headers = {"User-Agent": "InternOpsBot/1.0"}
    endpoints = ["https://himalayas.app/jobs/api?limit=50"]
    if opportunity_type == "internship":
        q_val = f"intern {query}".strip() if query.strip() else "intern"
        endpoints.append(f"https://himalayas.app/jobs/api/search?q={quote(q_val)}")
    elif query.strip():
        endpoints.append(f"https://himalayas.app/jobs/api/search?q={quote(query.strip())}")

    raw_jobs: list[dict[str, Any]] = []
    async with httpx.AsyncClient(timeout=10.0) as client:
        for url in endpoints:
            try:
                res = await client.get(url, headers=headers)
                if res.status_code < 400:
                    raw_jobs.extend(res.json().get("jobs") or [])
            except Exception:
                continue

    out: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    cap = 30
    for job in raw_jobs:
        if len(out) >= cap:
            break
        title = str(job.get("title") or "").strip()
        if not title:
            continue
        link = str(job.get("applicationLink") or job.get("guid") or "").strip()
        if not link or link in seen_urls:
            continue
        desc = str(job.get("description") or job.get("excerpt") or title)
        emp_meta = f"{title} {job.get('employmentType') or ''} {' '.join(job.get('seniority') or [])}"
        if opportunity_type == "job" and not _TECH_TITLE_RX.search(emp_meta):
            continue
        if not matches_opportunity_type(opportunity_type, emp_meta, desc):
            continue
        seen_urls.add(link)
        locs = [str(x).strip() for x in (job.get("locationRestrictions") or []) if str(x).strip()]
        out.append(
            {
                "title": title,
                "company": str(job.get("companyName") or "Remote Company").strip(),
                "sourceName": "Himalayas",
                "sourceType": "himalayas",
                "sourceUrl": link,
                "applyUrl": link,
                "location": ", ".join(locs[:3]) if locs else "Remote (Global)",
                "rawDescription": desc,
                "format": "html",
                "explicitWorkMode": "remote",
                "explicitStipend": _format_salary_range(
                    job.get("minSalary"),
                    job.get("maxSalary"),
                    str(job.get("currency") or "USD"),
                ),
                "postedAt": str(job.get("pubDate") or "") or None,
                "opportunityType": opportunity_type,
            }
        )
    return out


async def fetch_jobicy_opportunities(
    query: str = "",
    opportunity_type: str = "internship",
) -> list[dict[str, Any]]:
    await wait_for_host_slot("jobicy.com", 350)
    headers = {"User-Agent": "InternOpsBot/1.0"}
    endpoints = ["https://jobicy.com/api/v2/remote-jobs?count=50&industry=engineering"]
    if opportunity_type == "internship":
        endpoints.append("https://jobicy.com/api/v2/remote-jobs?count=30&tag=intern")
    elif query.strip():
        endpoints.append(f"https://jobicy.com/api/v2/remote-jobs?count=30&tag={quote(query.strip()[:40])}")

    raw_jobs: list[dict[str, Any]] = []
    async with httpx.AsyncClient(timeout=10.0) as client:
        for url in endpoints:
            try:
                res = await client.get(url, headers=headers)
                if res.status_code < 400:
                    raw_jobs.extend(res.json().get("jobs") or [])
            except Exception:
                continue

    out: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    cap = 30
    for job in raw_jobs:
        if len(out) >= cap:
            break
        title = str(job.get("jobTitle") or "").strip()
        link = str(job.get("url") or "").strip()
        if not title or not link or link in seen_urls:
            continue
        desc = str(job.get("jobDescription") or job.get("jobExcerpt") or title)
        jt = " ".join(str(x) for x in (job.get("jobType") or []))
        meta = f"{title} {jt} {job.get('jobLevel') or ''}"
        if opportunity_type == "job" and not _TECH_TITLE_RX.search(meta):
            continue
        if not matches_opportunity_type(opportunity_type, meta, desc):
            continue
        seen_urls.add(link)
        out.append(
            {
                "title": title,
                "company": str(job.get("companyName") or "Remote Company").strip(),
                "sourceName": "Jobicy",
                "sourceType": "jobicy",
                "sourceUrl": link,
                "applyUrl": link,
                "location": str(job.get("jobGeo") or "Remote").strip() or "Remote",
                "rawDescription": desc,
                "format": "html",
                "explicitWorkMode": "remote",
                "explicitStipend": _format_salary_range(
                    job.get("annualSalaryMin"),
                    job.get("annualSalaryMax"),
                    str(job.get("salaryCurrency") or "USD"),
                ),
                "postedAt": str(job.get("pubDate") or "") or None,
                "opportunityType": opportunity_type,
            }
        )
    return out


async def fetch_remoteok_opportunities(
    query: str = "",
    opportunity_type: str = "internship",
) -> list[dict[str, Any]]:
    await wait_for_host_slot("remoteok.com", 400)
    headers = {"User-Agent": "InternOpsBot/1.0"}
    async with httpx.AsyncClient(timeout=10.0) as client:
        res = await client.get("https://remoteok.com/api", headers=headers)
    if res.status_code >= 400:
        return []
    payload = res.json()
    if not isinstance(payload, list):
        return []

    out: list[dict[str, Any]] = []
    cap = 30
    q_low = query.strip().lower()
    for job in payload:
        if len(out) >= cap:
            break
        if not isinstance(job, dict) or not job.get("position"):
            continue
        title = str(job.get("position") or "").strip()
        tags = " ".join(str(t) for t in (job.get("tags") or []))
        desc = str(job.get("description") or f"{title} {tags}")
        meta = f"{title} {tags}"
        if opportunity_type == "job" and not _TECH_TITLE_RX.search(meta):
            continue
        if not matches_opportunity_type(opportunity_type, meta, desc):
            continue
        if q_low and len(q_low) >= 3 and q_low not in f"{meta} {desc[:600]}".lower():
            # Keep matching query first, only filter on job mode if user typed a focused query
            if opportunity_type == "job" and len(out) >= 12:
                continue
        src_url = str(job.get("url") or job.get("apply_url") or "").strip()
        if not src_url:
            continue
        apply_url = str(job.get("apply_url") or src_url).strip()
        out.append(
            {
                "title": title,
                "company": str(job.get("company") or "Remote Company").strip(),
                "sourceName": "RemoteOK",
                "sourceType": "remoteok",
                "sourceUrl": src_url,
                "applyUrl": apply_url,
                "location": str(job.get("location") or "Remote").strip() or "Remote",
                "rawDescription": desc,
                "format": "html",
                "explicitWorkMode": "remote",
                "explicitStipend": _format_salary_range(job.get("salary_min"), job.get("salary_max"), "USD"),
                "postedAt": str(job.get("date") or "") or None,
                "opportunityType": opportunity_type,
            }
        )
    return out


def _xml_child_text(node: ET.Element, *names: str) -> str:
    for child in node:
        tag = child.tag.split("}")[-1].lower()
        if tag in names:
            if child.text and child.text.strip():
                return child.text.strip()
            href = child.attrib.get("href")
            if href:
                return href.strip()
    return ""


def parse_rss_job_feed(
    xml_text: str,
    *,
    source_name: str,
    source_type: str,
    default_url: str,
    opportunity_type: str = "internship",
) -> list[dict[str, Any]]:
    try:
        root = ET.fromstring((xml_text or "").strip())
    except ET.ParseError:
        return []

    nodes = [
        el
        for el in root.iter()
        if el.tag.split("}")[-1].lower() in ("item", "entry")
    ]
    out: list[dict[str, Any]] = []
    cap = 30
    for node in nodes:
        if len(out) >= cap:
            break
        raw_title = _xml_child_text(node, "title")
        if not raw_title:
            continue
        link = _xml_child_text(node, "link", "guid") or default_url
        desc = _xml_child_text(node, "description", "summary", "content") or raw_title
        region = _xml_child_text(node, "region") or "Remote"
        category = _xml_child_text(node, "category")
        pub_date = _xml_child_text(node, "pubdate", "published", "updated") or None

        company = source_name
        title = raw_title
        if ": " in raw_title:
            parts = raw_title.split(": ", 1)
            if len(parts[0].strip()) >= 2 and len(parts[1].strip()) >= 3:
                company = parts[0].strip()
                title = parts[1].strip()

        meta = f"{title} {category}"
        if opportunity_type == "job" and not _TECH_TITLE_RX.search(meta):
            continue
        if not matches_opportunity_type(opportunity_type, meta, desc):
            continue
        out.append(
            {
                "title": title,
                "company": company,
                "sourceName": source_name,
                "sourceType": source_type,
                "sourceUrl": link,
                "applyUrl": link,
                "location": region,
                "rawDescription": desc,
                "format": "html",
                "explicitWorkMode": "remote",
                "postedAt": pub_date,
                "opportunityType": opportunity_type,
            }
        )
    return out


async def fetch_wwr_opportunities(opportunity_type: str = "internship") -> list[dict[str, Any]]:
    await wait_for_host_slot("weworkremotely.com", 400)
    url = "https://weworkremotely.com/categories/remote-programming-jobs.rss"
    async with httpx.AsyncClient(timeout=10.0) as client:
        res = await client.get(url, headers={"User-Agent": "InternOpsBot/1.0"})
    if res.status_code >= 400:
        return []
    return parse_rss_job_feed(
        res.text,
        source_name="We Work Remotely",
        source_type="wwr",
        default_url=url,
        opportunity_type=opportunity_type,
    )


async def try_fetch_custom_feed_url(
    raw_url: str,
    opportunity_type: str = "internship",
    query: str = "",
) -> tuple[bool, list[dict[str, Any]]]:
    ok, parsed, _ = validate_public_url(raw_url)
    if not ok or parsed is None:
        return False, []

    host = (parsed.hostname or "").lower()
    if "himalayas.app" in host:
        return True, await fetch_himalayas_opportunities(query, opportunity_type)
    if "jobicy.com" in host:
        return True, await fetch_jobicy_opportunities(query, opportunity_type)
    if "remoteok.com" in host:
        return True, await fetch_remoteok_opportunities(query, opportunity_type)
    if "weworkremotely.com" in host:
        return True, await fetch_wwr_opportunities(opportunity_type)

    lower_url = raw_url.lower()
    if re.search(r"(\.rss|\.xml|/feed(?:/|$|\?))", lower_url):
        allowed, _ = await check_robots_txt(raw_url)
        if not allowed:
            return False, []
        await wait_for_host_slot(host, 400)
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
            res = await client.get(raw_url, headers={"User-Agent": "InternOpsBot/1.0"})
        if res.status_code < 400 and ("<item" in res.text.lower() or "<entry" in res.text.lower()):
            return True, parse_rss_job_feed(
                res.text,
                source_name=host.replace("www.", ""),
                source_type="rss",
                default_url=raw_url,
                opportunity_type=opportunity_type,
            )

    return False, []
