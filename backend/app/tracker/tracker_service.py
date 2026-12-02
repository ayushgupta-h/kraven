from __future__ import annotations

import asyncio
import json
import uuid
from datetime import datetime, timezone
from typing import Any

from app.ai.orchestrator import complete_text
from app.db.client import get_db_client
from app.guards.posting_guard import csv_safe_cell

APPLICATION_STATUSES = ("saved", "applied", "shortlisted", "interviewed", "selected", "rejected")
_OPEN_STATUSES = {"saved", "applied", "shortlisted", "interviewed"}


async def list_applications(
    user_id: str,
    opportunity_type: str | None = None,
    access_token: str | None = None,
) -> list[dict[str, Any]]:
    db = get_db_client(access_token)
    app_rows, internship_rows, match_rows, event_rows = await asyncio.gather(
        db.table("kraven_applications").select("*").eq("user_id", user_id).order("updated_at", ascending=False).execute(),
        db.table("kraven_internships")
        .select(
            "id, opportunity_type, title, company, region, location, work_mode, duration, source_name, source_url, apply_url, stipend_text, contact_email, domain_tags_json"
        )
        .eq("user_id", user_id)
        .execute(),
        db.table("kraven_match_evaluations").select("internship_id, overall_score, fit_band, eligibility_gate").eq("user_id", user_id).execute(),
        db.table("kraven_application_events")
        .select("id, application_id, event_type, title, details, created_at")
        .eq("user_id", user_id)
        .order("created_at", ascending=False)
        .execute(),
    )

    internship_by_id = {str(i["id"]): i for i in (internship_rows or [])}
    match_by_internship = {str(m["internship_id"]): m for m in (match_rows or [])}
    events_by_app: dict[str, list[dict[str, Any]]] = {}
    for e in event_rows or []:
        events_by_app.setdefault(str(e["application_id"]), []).append(e)

    has_type_filter = opportunity_type in ("job", "internship")
    now_dt = datetime.now(timezone.utc)
    result: list[dict[str, Any]] = []

    for r in app_rows or []:
        internship = internship_by_id.get(str(r["internship_id"]))
        if not internship:
            continue
        item_type = "job" if internship.get("opportunity_type") == "job" else "internship"
        if has_type_filter and item_type != opportunity_type:
            continue

        match = match_by_internship.get(str(r["internship_id"])) or {}
        try:
            last_act = datetime.fromisoformat(str(r["last_activity_at"]).replace("Z", "+00:00"))
            days_quiet = max(0, int((now_dt - last_act).total_seconds() // 86400))
        except Exception:
            days_quiet = 0

        status = str(r["status"])
        is_open = status in _OPEN_STATUSES
        events = events_by_app.get(str(r["id"]), [])

        raw_score = match.get("overall_score")
        result.append(
            {
                "id": str(r["id"]),
                "internshipId": str(r["internship_id"]),
                "opportunityType": item_type,
                "title": str(internship["title"]),
                "company": str(internship["company"]),
                "region": str(internship["region"]),
                "location": str(internship.get("location") or ""),
                "workMode": str(internship["work_mode"]),
                "duration": str(internship.get("duration") or "Not specified"),
                "sourceName": str(internship.get("source_name") or ""),
                "sourceUrl": str(internship["source_url"]),
                "applyUrl": str(internship["apply_url"]),
                "stipendText": str(internship.get("stipend_text") or "Not specified"),
                "contactEmail": str(internship.get("contact_email") or ""),
                "domainTags": json.loads(str(internship.get("domain_tags_json") or "[]")),
                "overallScore": float(raw_score) if raw_score is not None else None,
                "fitBand": str(match["fit_band"]) if match.get("fit_band") else None,
                "eligibilityGate": str(match["eligibility_gate"]) if match.get("eligibility_gate") else None,
                "status": status,
                "appliedAt": str(r["applied_at"]) if r.get("applied_at") else None,
                "deadline": str(r["deadline"]) if r.get("deadline") else None,
                "nextInterviewAt": str(r["next_interview_at"]) if r.get("next_interview_at") else None,
                "notes": str(r.get("notes") or ""),
                "followUpCount": int(r.get("follow_up_count") or 0),
                "lastActivityAt": str(r["last_activity_at"]),
                "daysQuiet": days_quiet,
                "needsFollowUp": is_open and status != "saved" and days_quiet >= 10,
                "isStale": is_open and days_quiet >= 60,
                "createdAt": str(r["created_at"]),
                "updatedAt": str(r["updated_at"]),
                "events": [
                    {
                        "id": str(e["id"]),
                        "eventType": str(e["event_type"]),
                        "title": str(e["title"]),
                        "details": str(e["details"]),
                        "createdAt": str(e["created_at"]),
                    }
                    for e in events
                ],
            }
        )
    return result


async def update_application(
    *,
    user_id: str,
    application_id: str,
    status: str | None = None,
    deadline: Any = ...,
    next_interview_at: Any = ...,
    notes: str | None = None,
    access_token: str | None = None,
) -> dict[str, Any]:
    db = get_db_client(access_token)
    existing = (
        await db.table("kraven_applications")
        .select("*")
        .eq("id", application_id)
        .eq("user_id", user_id)
        .maybe_single()
        .execute()
    )
    if not existing:
        raise ValueError("Application not found")

    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    next_status = status or str(existing["status"])
    applied_at = existing.get("applied_at") or (now if next_status == "applied" else None)

    await (
        db.table("kraven_applications")
        .update(
            {
                "status": next_status,
                "applied_at": applied_at,
                "deadline": existing.get("deadline") if deadline is ... else deadline,
                "next_interview_at": existing.get("next_interview_at") if next_interview_at is ... else next_interview_at,
                "notes": notes if notes is not None else existing.get("notes", ""),
                "last_activity_at": now,
                "updated_at": now,
            }
        )
        .eq("id", application_id)
        .eq("user_id", user_id)
        .execute()
    )

    if status and status != existing["status"]:
        await db.table("kraven_application_events").insert(
            {
                "id": str(uuid.uuid4()),
                "user_id": user_id,
                "application_id": application_id,
                "event_type": "status_change",
                "title": f"Status changed: {existing['status']} -> {status}",
                "details": notes or "",
                "created_at": now,
            }
        ).execute()
    elif next_interview_at is not ... and next_interview_at:
        await db.table("kraven_application_events").insert(
            {
                "id": str(uuid.uuid4()),
                "user_id": user_id,
                "application_id": application_id,
                "event_type": "interview_scheduled",
                "title": f"Interview scheduled for {next_interview_at}",
                "details": "",
                "created_at": now,
            }
        ).execute()

    apps = await list_applications(user_id, None, access_token)
    return next(a for a in apps if a["id"] == application_id)


async def upsert_application(
    *,
    user_id: str,
    internship_id: str,
    status: str = "saved",
    deadline: Any = ...,
    notes: str | None = None,
    access_token: str | None = None,
) -> dict[str, Any]:
    db = get_db_client(access_token)
    existing, internship = await asyncio.gather(
        db.table("kraven_applications").select("id, status").eq("user_id", user_id).eq("internship_id", internship_id).maybe_single().execute(),
        db.table("kraven_internships").select("deadline, title, company").eq("id", internship_id).eq("user_id", user_id).maybe_single().execute(),
    )
    if not internship:
        raise ValueError("Internship not found")

    if existing:
        return await update_application(
            user_id=user_id,
            application_id=str(existing["id"]),
            status=status,
            deadline=deadline,
            notes=notes,
            access_token=access_token,
        )

    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    app_id = str(uuid.uuid4())
    applied_at = now if status == "applied" else None
    resolved_deadline = internship.get("deadline") if deadline is ... else deadline

    await db.table("kraven_applications").insert(
        {
            "id": app_id,
            "user_id": user_id,
            "internship_id": internship_id,
            "status": status,
            "applied_at": applied_at,
            "deadline": resolved_deadline,
            "notes": notes or "",
            "last_activity_at": now,
            "created_at": now,
            "updated_at": now,
        }
    ).execute()

    await db.table("kraven_application_events").insert(
        {
            "id": str(uuid.uuid4()),
            "user_id": user_id,
            "application_id": app_id,
            "event_type": "created",
            "title": f"Added as {status}",
            "details": f"{internship['title']} at {internship['company']}",
            "created_at": now,
        }
    ).execute()

    apps = await list_applications(user_id, None, access_token)
    return next(a for a in apps if a["id"] == app_id)


async def bulk_upsert_applications(
    *,
    user_id: str,
    internship_ids: list[str],
    status: str = "saved",
    access_token: str | None = None,
) -> dict[str, int]:
    unique_ids = list(dict.fromkeys(i.strip() for i in internship_ids if i.strip()))
    if not unique_ids:
        return {"requestedCount": 0, "createdCount": 0, "skippedExistingCount": 0, "notFoundCount": 0}

    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    applied_at = now if status == "applied" else None
    db = get_db_client(access_token)

    existing_rows, internship_rows = await asyncio.gather(
        db.table("kraven_applications").select("internship_id").eq("user_id", user_id).in_("internship_id", unique_ids).execute(),
        db.table("kraven_internships").select("id, deadline, title, company").eq("user_id", user_id).in_("id", unique_ids).execute(),
    )

    existing_set = {str(r["internship_id"]) for r in (existing_rows or [])}
    internship_by_id = {str(i["id"]): i for i in (internship_rows or [])}

    created_count = 0
    skipped_existing = 0
    not_found = 0
    new_apps: list[dict[str, Any]] = []
    new_events: list[dict[str, Any]] = []

    for internship_id in unique_ids:
        if internship_id in existing_set:
            skipped_existing += 1
            continue
        internship = internship_by_id.get(internship_id)
        if not internship:
            not_found += 1
            continue
        app_id = str(uuid.uuid4())
        new_apps.append(
            {
                "id": app_id,
                "user_id": user_id,
                "internship_id": internship_id,
                "status": status,
                "applied_at": applied_at,
                "deadline": internship.get("deadline"),
                "notes": "",
                "last_activity_at": now,
                "created_at": now,
                "updated_at": now,
            }
        )
        new_events.append(
            {
                "id": str(uuid.uuid4()),
                "user_id": user_id,
                "application_id": app_id,
                "event_type": "created",
                "title": f"Added as {status}",
                "details": f"Bulk saved from Discovery Hub ({internship['title']} at {internship['company']})",
                "created_at": now,
            }
        )
        created_count += 1

    if new_apps:
        await db.table("kraven_applications").insert(new_apps).execute()
        await db.table("kraven_application_events").insert(new_events).execute()

    return {
        "requestedCount": len(unique_ids),
        "createdCount": created_count,
        "skippedExistingCount": skipped_existing,
        "notFoundCount": not_found,
    }


async def draft_followup_message(
    user_id: str,
    user_name: str,
    application_id: str,
    mark_sent: bool = False,
    access_token: str | None = None,
) -> dict[str, Any]:
    apps = await list_applications(user_id, None, access_token)
    app = next((a for a in apps if a["id"] == application_id), None)
    if not app:
        raise ValueError("Application not found")

    if mark_sent:
        now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        db = get_db_client(access_token)
        await (
            db.table("kraven_applications")
            .update(
                {
                    "follow_up_count": int(app["followUpCount"]) + 1,
                    "last_activity_at": now,
                    "updated_at": now,
                }
            )
            .eq("id", application_id)
            .eq("user_id", user_id)
            .execute()
        )
        await db.table("kraven_application_events").insert(
            {
                "id": str(uuid.uuid4()),
                "user_id": user_id,
                "application_id": application_id,
                "event_type": "followup_sent",
                "title": "Follow-up logged",
                "details": "Student recorded follow-up outreach",
                "created_at": now,
            }
        ).execute()
        updated_apps = await list_applications(user_id, None, access_token)
        return {"application": next(a for a in updated_apps if a["id"] == application_id), "draft": ""}

    try:
        res = await complete_text(
            user_id=user_id,
            access_token=access_token,
            task_type="followup_draft",
            system_prompt="Write a polite, concise (80-120 words) internship application follow-up email from a student. No fluff.",
            user_prompt=(
                f"Student: {user_name}\nRole: {app['title']} at {app['company']}\n"
                f"Current status: {app['status']}\nDays since last activity: {app['daysQuiet']}\n"
                f"Contact email: {app['contactEmail'] or 'Hiring Team'}"
            ),
            max_tokens=400,
            temperature=0.3,
        )
        draft = res.content
    except Exception:
        draft = (
            f"Subject: Follow-up on {app['title']} Application — {user_name}\n\n"
            f"Hi {app['company']} Hiring Team,\n\n"
            f"I hope you're having a great week. I wanted to kindly follow up on my application for the {app['title']} internship "
            f"({app['daysQuiet']} days since my last update) and reiterate my strong interest in contributing to your team.\n\n"
            "Please let me know if any additional information or portfolio links would be helpful.\n\n"
            f"Best regards,\n{user_name}"
        )

    return {"application": app, "draft": draft}


async def export_applications_csv(
    user_id: str,
    opportunity_type: str | None = None,
    access_token: str | None = None,
) -> str:
    apps = await list_applications(user_id, opportunity_type, access_token)
    headers = [
        "Company",
        "Role",
        "Status",
        "Score",
        "Region",
        "WorkMode",
        "Stipend",
        "Deadline",
        "NextInterview",
        "DaysQuiet",
        "FollowUps",
        "SourceURL",
        "Notes",
    ]
    lines = [",".join(csv_safe_cell(h) for h in headers)]
    for a in apps:
        row_cells = [
            a["company"],
            a["title"],
            a["status"],
            a["overallScore"] if a["overallScore"] is not None else "",
            a["region"],
            a["workMode"],
            a["stipendText"],
            a["deadline"] or "",
            a["nextInterviewAt"] or "",
            a["daysQuiet"],
            a["followUpCount"],
            a["sourceUrl"],
            a["notes"],
        ]
        lines.append(",".join(csv_safe_cell(c) for c in row_cells))
    return "\r\n".join(lines)
