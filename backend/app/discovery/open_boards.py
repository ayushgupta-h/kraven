from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from urllib.parse import quote

import httpx

from app.discovery.classifier import matches_opportunity_type
from app.security.rate_limiter import wait_for_host_slot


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
