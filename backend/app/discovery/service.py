from __future__ import annotations

import asyncio
import json
import re
import uuid
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable

import httpx

from app.ai.embeddings import embed_and_store_internships
from app.ai.orchestrator import get_effective_credentials
from app.db.client import get_db_client
from app.discovery.ats_boards import (
    DEFAULT_ASHBY_BOARDS,
    DEFAULT_GREENHOUSE_BOARDS,
    DEFAULT_LEVER_BOARDS,
    fetch_ashby_board,
    fetch_greenhouse_board,
    fetch_lever_board,
    try_fetch_custom_ats_url,
)
from app.discovery.classifier import classify_domains, classify_raw_internship, classify_region
from app.discovery.firecrawl import crawl_career_url_via_firecrawl, search_internships_via_firecrawl
from app.discovery.open_boards import (
    fetch_arbeitnow_internships,
    fetch_himalayas_opportunities,
    fetch_jobicy_opportunities,
    fetch_remoteok_opportunities,
    fetch_remotive_internships,
    fetch_wwr_opportunities,
    try_fetch_custom_feed_url,
)
from app.guards.job_key import make_canonical_job_key
from app.guards.robots_check import validate_public_url
from app.security.logger import log_event

_UNREACHABLE_MAX_ATTEMPTS = 3
_UNREACHABLE_MIN_SPAN_SEC = 48 * 60 * 60


def _safe_json(raw: Any, fallback: Any) -> Any:
    if not raw or not isinstance(raw, str):
        return fallback
    try:
        return json.loads(raw)
    except Exception:
        return fallback


def map_internship_row(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(row["id"]),
        "userId": str(row["user_id"]),
        "opportunityType": "job" if row.get("opportunity_type") == "job" else "internship",
        "canonicalKey": str(row.get("canonical_key") or ""),
        "title": str(row.get("title") or ""),
        "company": str(row.get("company") or ""),
        "sourceName": str(row.get("source_name") or ""),
        "sourceType": str(row.get("source_type") or ""),
        "sourceUrl": str(row.get("source_url") or ""),
        "applyUrl": str(row.get("apply_url") or ""),
        "domainTags": list(dict.fromkeys(_safe_json(row.get("domain_tags_json"), []))),
        "workMode": row.get("work_mode") or "onsite",
        "region": row.get("region") or "Global",
        "location": row.get("location") or "Not specified",
        "isPaid": row.get("is_paid") or "unspecified",
        "stipendMin": row.get("stipend_min"),
        "stipendMax": row.get("stipend_max"),
        "stipendCurrency": row.get("stipend_currency") or "",
        "stipendText": row.get("stipend_text") or "Not specified",
        "duration": row.get("duration") or "Not specified",
        "requiredSkills": list(dict.fromkeys(_safe_json(row.get("required_skills_json"), []))),
        "experienceLevel": row.get("experience_level") or "Student / Fresher",
        "eligibilityNotes": row.get("eligibility_notes") or "",
        "academicRequirement": row.get("academic_requirement") or "",
        "deadline": row.get("deadline"),
        "isAcceptingApplications": row.get("is_accepting_applications") == 1,
        "status": row.get("status") or "active",
        "unreachableAttempts": int(row.get("unreachable_attempts") or 0),
        "firstUnreachableAt": row.get("first_unreachable_at"),
        "lastCheckedAt": row.get("last_checked_at"),
        "guardVerdict": row.get("guard_verdict") or "clean",
        "guardFlags": _safe_json(row.get("guard_flags_json"), []),
        "cleanedDescription": row.get("cleaned_description") or "",
        "contactEmail": row.get("contact_email") or "",
        "discoveredAt": str(row.get("discovered_at") or ""),
        "updatedAt": str(row.get("updated_at") or ""),
    }


async def ingest_raw_internships(
    user_id: str,
    raw_list: list[dict[str, Any]],
    default_type: str = "internship",
    access_token: str | None = None,
) -> dict[str, Any]:
    db = get_db_client(access_token)
    existing_rows = (
        await db.table("kraven_internships")
        .select("canonical_key, source_url")
        .eq("user_id", user_id)
        .execute()
    ) or []

    seen_keys = {str(r.get("canonical_key") or "") for r in existing_rows}
    seen_urls = {str(r.get("source_url") or "").rstrip("/") for r in existing_rows}

    duplicates_skipped = 0
    expired_flagged = 0
    new_ids: list[str] = []
    rows_to_insert: list[dict[str, Any]] = []
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

    for raw in raw_list:
        title = raw.get("title")
        source_url = raw.get("sourceUrl")
        if not title or not source_url:
            continue
        norm_url = str(source_url).rstrip("/")
        key = make_canonical_job_key(str(raw.get("company") or ""), str(title), norm_url)

        if key in seen_keys or norm_url in seen_urls:
            duplicates_skipped += 1
            continue

        classified = classify_raw_internship(raw, default_type)
        if classified["guardVerdict"] == "refused":
            continue

        seen_keys.add(key)
        seen_urls.add(norm_url)

        row_id = str(uuid.uuid4())
        rows_to_insert.append(
            {
                "id": row_id,
                "user_id": user_id,
                "opportunity_type": classified["opportunityType"],
                "canonical_key": key,
                "title": classified["title"],
                "company": classified["company"],
                "source_name": classified["sourceName"],
                "source_type": classified["sourceType"],
                "source_url": classified["sourceUrl"],
                "apply_url": classified["applyUrl"],
                "domain_tags_json": json.dumps(classified["domainTags"]),
                "work_mode": classified["workMode"],
                "region": classified["region"],
                "location": classified["location"],
                "is_paid": classified["isPaid"],
                "stipend_min": classified["stipendMin"],
                "stipend_max": classified["stipendMax"],
                "stipend_currency": classified["stipendCurrency"],
                "stipend_text": classified["stipendText"],
                "duration": classified["duration"],
                "required_skills_json": json.dumps(classified["requiredSkills"]),
                "experience_level": classified["experienceLevel"],
                "eligibility_notes": classified["eligibilityNotes"],
                "academic_requirement": classified["academicRequirement"],
                "deadline": classified["deadline"],
                "is_accepting_applications": 1 if classified["isAcceptingApplications"] else 0,
                "status": classified["status"],
                "guard_verdict": classified["guardVerdict"],
                "guard_flags_json": json.dumps(classified["guardFlags"]),
                "cleaned_description": classified["cleanedDescription"],
                "contact_email": classified["contactEmail"],
                "discovered_at": now,
                "updated_at": now,
            }
        )
        if classified["status"] == "expired":
            expired_flagged += 1
        new_ids.append(row_id)

    for i in range(0, len(rows_to_insert), 20):
        chunk = rows_to_insert[i : i + 20]
        await (
            db.table("kraven_internships")
            .upsert(chunk, on_conflict="user_id,canonical_key", ignore_duplicates=True)
            .execute()
        )

    try:
        await embed_and_store_internships(user_id, rows_to_insert, access_token=access_token)
    except Exception:
        pass

    return {
        "totalFound": len(raw_list),
        "newAdded": len(rows_to_insert),
        "duplicatesSkipped": duplicates_skipped,
        "expiredFlagged": expired_flagged,
        "newIds": new_ids,
    }


async def _safe_coro(coro: Awaitable[list[dict[str, Any]]]) -> list[dict[str, Any]]:
    try:
        return await coro
    except Exception:
        return []


async def execute_discovery_pipeline(
    user_id: str,
    req: dict[str, Any],
    on_progress: Callable[[int, str], Awaitable[None]] | None = None,
    access_token: str | None = None,
) -> dict[str, Any]:
    opportunity_type = req.get("opportunityType") or "internship"
    noun = "jobs" if opportunity_type == "job" else "internships"
    run_id = str(uuid.uuid4())
    started_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    db = get_db_client(access_token)

    await db.table("kraven_discovery_runs").insert(
        {
            "id": run_id,
            "user_id": user_id,
            "opportunity_type": opportunity_type,
            "query": req.get("query") or "",
            "domains_json": json.dumps(req.get("domains") or []),
            "regions_json": json.dumps(req.get("regions") or []),
            "sources_json": json.dumps(req.get("sources") or []),
            "custom_urls_json": json.dumps(req.get("customUrls") or []),
            "status": "running",
            "started_at": started_at,
        }
    ).execute()

    creds = await get_effective_credentials(user_id, access_token)
    collected: list[dict[str, Any]] = []
    warnings: list[str] = []
    sources = req.get("sources") or []
    query = req.get("query") or ""
    cities = [str(c).strip() for c in (req.get("cities") or []) if str(c).strip()]

    try:
        if on_progress:
            await on_progress(10, f"Querying public ATS boards for {noun} (Greenhouse / Lever / Ashby)...")
        tasks: list[Awaitable[list[dict[str, Any]]]] = []
        if "greenhouse" in sources:
            for b in DEFAULT_GREENHOUSE_BOARDS:
                tasks.append(_safe_coro(fetch_greenhouse_board(b["token"], b["name"], opportunity_type, query, cities)))
        if "lever" in sources:
            for b in DEFAULT_LEVER_BOARDS:
                tasks.append(_safe_coro(fetch_lever_board(b["token"], b["name"], opportunity_type, query, cities)))
        if "ashby" in sources:
            for b in DEFAULT_ASHBY_BOARDS:
                tasks.append(_safe_coro(fetch_ashby_board(b["token"], b["name"], opportunity_type, query, cities)))
        if "remotive" in sources:
            tasks.append(_safe_coro(fetch_remotive_internships(query, opportunity_type)))
        if "arbeitnow" in sources:
            tasks.append(_safe_coro(fetch_arbeitnow_internships(opportunity_type)))
        if "himalayas" in sources:
            tasks.append(_safe_coro(fetch_himalayas_opportunities(query, opportunity_type)))
        if "jobicy" in sources:
            tasks.append(_safe_coro(fetch_jobicy_opportunities(query, opportunity_type)))
        if "remoteok" in sources:
            tasks.append(_safe_coro(fetch_remoteok_opportunities(query, opportunity_type)))
        if "wwr" in sources:
            tasks.append(_safe_coro(fetch_wwr_opportunities(opportunity_type)))

        if tasks:
            batches = await asyncio.gather(*tasks)
            for batch in batches:
                collected.extend(batch)

        custom_urls = req.get("customUrls") or []
        if custom_urls:
            if on_progress:
                await on_progress(45, f"Inspecting {len(custom_urls)} custom career portal URL(s)...")
            for raw_url in custom_urls[:6]:
                ok, _, reason = validate_public_url(raw_url)
                if not ok:
                    warnings.append(f"Blocked URL {raw_url}: {reason}")
                    continue
                handled, ats_items = await try_fetch_custom_ats_url(raw_url, opportunity_type, query, cities)
                if handled:
                    collected.extend(ats_items)
                else:
                    feed_handled, feed_items = await try_fetch_custom_feed_url(raw_url, opportunity_type, query)
                    if feed_handled:
                        collected.extend(feed_items)
                    else:
                        fc_items, skipped_reason = await crawl_career_url_via_firecrawl(
                            api_key=creds.firecrawlKey,
                            career_url=raw_url,
                            opportunity_type=opportunity_type,
                        )
                        if skipped_reason:
                            warnings.append(skipped_reason)
                        collected.extend(fc_items)

        if "firecrawl" in sources:
            if on_progress:
                await on_progress(68, f"Searching global {noun} portals via Firecrawl...")
            fc_items, fc_errors = await search_internships_via_firecrawl(
                api_key=creds.firecrawlKey,
                query=query,
                domains=req.get("domains") or [],
                regions=req.get("regions") or [],
                cities=cities,
                opportunity_type=opportunity_type,
            )
            warnings.extend(fc_errors)
            collected.extend(fc_items)

        if on_progress:
            await on_progress(85, "Running posting_guard sanitization & canonical deduplication...")
        stats = await ingest_raw_internships(user_id, collected, opportunity_type, access_token)

        await (
            db.table("kraven_discovery_runs")
            .update(
                {
                    "total_found": stats["totalFound"],
                    "new_added": stats["newAdded"],
                    "duplicates_skipped": stats["duplicatesSkipped"],
                    "expired_flagged": stats["expiredFlagged"],
                    "status": "completed",
                    "error": "; ".join(warnings),
                    "completed_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
                }
            )
            .eq("id", run_id)
            .eq("user_id", user_id)
            .execute()
        )
        if on_progress:
            await on_progress(100, f"Discovery complete: {stats['newAdded']} new, {stats['duplicatesSkipped']} deduped.")

        return {"runId": run_id, **stats, "warnings": warnings}
    except Exception as exc:
        msg = str(exc)
        await (
            db.table("kraven_discovery_runs")
            .update(
                {
                    "status": "failed",
                    "error": msg,
                    "completed_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
                }
            )
            .eq("id", run_id)
            .eq("user_id", user_id)
            .execute()
        )
        log_event("error", "discovery_run_failed", {"userId": user_id, "runId": run_id, "error": msg})
        raise


async def run_expiry_sweep(
    user_id: str,
    check_live_urls: bool = False,
    access_token: str | None = None,
) -> dict[str, int]:
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    db = get_db_client(access_token)

    rows = (
        await db.table("kraven_internships")
        .select("*")
        .eq("user_id", user_id)
        .in_("status", ["active", "unreachable"])
        .execute()
    ) or []

    expired_by_deadline = 0
    expired_by_url = 0
    unreachable = 0

    for row in rows:
        deadline = row.get("deadline")
        if deadline and re.match(r"^\d{4}-\d{2}-\d{2}$", str(deadline)) and str(deadline) < today:
            await (
                db.table("kraven_internships")
                .update(
                    {
                        "status": "expired",
                        "is_accepting_applications": 0,
                        "last_checked_at": now,
                        "updated_at": now,
                    }
                )
                .eq("id", row["id"])
                .eq("user_id", user_id)
                .execute()
            )
            expired_by_deadline += 1
            continue

        if not check_live_urls:
            continue
        ok, _, _ = validate_public_url(str(row.get("source_url") or ""))
        if not ok:
            continue

        try:
            async with httpx.AsyncClient(timeout=6.0) as client:
                res = await client.head(str(row["source_url"]))
            if res.status_code in (404, 410):
                await (
                    db.table("kraven_internships")
                    .update(
                        {
                            "status": "expired",
                            "is_accepting_applications": 0,
                            "last_checked_at": now,
                            "updated_at": now,
                        }
                    )
                    .eq("id", row["id"])
                    .eq("user_id", user_id)
                    .execute()
                )
                expired_by_url += 1
            elif res.status_code < 400:
                await (
                    db.table("kraven_internships")
                    .update(
                        {
                            "status": "active",
                            "unreachable_attempts": 0,
                            "first_unreachable_at": None,
                            "last_checked_at": now,
                            "updated_at": now,
                        }
                    )
                    .eq("id", row["id"])
                    .eq("user_id", user_id)
                    .execute()
                )
            else:
                raise RuntimeError(f"HTTP {res.status_code}")
        except Exception:
            attempts = int(row.get("unreachable_attempts") or 0) + 1
            first_at = row.get("first_unreachable_at") or now
            try:
                first_dt = datetime.fromisoformat(str(first_at).replace("Z", "+00:00"))
                elapsed = (datetime.now(timezone.utc) - first_dt).total_seconds()
            except Exception:
                elapsed = 0.0
            if attempts >= _UNREACHABLE_MAX_ATTEMPTS and elapsed >= _UNREACHABLE_MIN_SPAN_SEC:
                await (
                    db.table("kraven_internships")
                    .update(
                        {
                            "status": "expired",
                            "is_accepting_applications": 0,
                            "unreachable_attempts": attempts,
                            "first_unreachable_at": first_at,
                            "last_checked_at": now,
                            "updated_at": now,
                        }
                    )
                    .eq("id", row["id"])
                    .eq("user_id", user_id)
                    .execute()
                )
                expired_by_url += 1
            else:
                await (
                    db.table("kraven_internships")
                    .update(
                        {
                            "status": "unreachable",
                            "unreachable_attempts": attempts,
                            "first_unreachable_at": first_at,
                            "last_checked_at": now,
                            "updated_at": now,
                        }
                    )
                    .eq("id", row["id"])
                    .eq("user_id", user_id)
                    .execute()
                )
                unreachable += 1

    return {
        "checked": len(rows),
        "expiredByDeadline": expired_by_deadline,
        "expiredByUrl": expired_by_url,
        "unreachable": unreachable,
    }


async def reclassify_stored_internships(
    user_id: str,
    access_token: str | None = None,
) -> int:
    db = get_db_client(access_token)
    rows = await db.table("kraven_internships").select("*").eq("user_id", user_id).execute() or []
    updated = 0
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    for r in rows:
        next_region = classify_region(str(r.get("location") or ""), str(r.get("cleaned_description") or ""), str(r.get("title") or ""))
        next_domains = json.dumps(classify_domains(str(r.get("title") or ""), str(r.get("cleaned_description") or "")))
        if next_region != r.get("region") or next_domains != r.get("domain_tags_json"):
            await (
                db.table("kraven_internships")
                .update({"region": next_region, "domain_tags_json": next_domains, "updated_at": now})
                .eq("id", r["id"])
                .eq("user_id", user_id)
                .execute()
            )
            updated += 1
    return updated
