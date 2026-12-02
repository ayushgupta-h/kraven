from __future__ import annotations

import asyncio
import json
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, Query

from app.ai.orchestrator import get_effective_credentials
from app.auth.session import UserContext, get_current_user_context
from app.jobs.worker import list_background_jobs
from app.profile.profile_service import get_or_create_profile
from app.tracker.tracker_service import list_applications

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


@router.get("")
async def get_dashboard(
    type: str | None = Query(default=None),
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    opp_type = type if type in ("job", "internship") else None

    intern_q = (
        ctx.db.table("kraven_internships")
        .select("id, title, company, region, work_mode, stipend_text, deadline, source_name, status, opportunity_type")
        .eq("user_id", ctx.user.id)
    )
    if opp_type:
        intern_q = intern_q.eq("opportunity_type", opp_type)

    profile, creds, intern_rows, match_rows, applications, jobs, ai_logs = await asyncio.gather(
        get_or_create_profile(ctx.user.id, ctx.access_token),
        get_effective_credentials(ctx.user.id, ctx.access_token),
        intern_q.execute(),
        ctx.db.table("kraven_match_evaluations")
        .select("internship_id, overall_score, fit_band, eligibility_gate, matching_skills_json")
        .eq("user_id", ctx.user.id)
        .execute(),
        list_applications(ctx.user.id, opp_type, ctx.access_token),
        list_background_jobs(ctx.user.id, 6, ctx.access_token),
        ctx.db.table("kraven_ai_call_logs")
        .select("provider, model, status, latency_ms, fallback_from, task_type, created_at")
        .eq("user_id", ctx.user.id)
        .order("created_at", ascending=False)
        .limit(8)
        .execute(),
    )

    match_by_id = {str(m["internship_id"]): m for m in (match_rows or [])}
    total = 0
    active = 0
    expired = 0
    scored = 0
    strong_fits = 0
    candidate_top: list[dict[str, Any]] = []

    for r in intern_rows or []:
        total += 1
        st = str(r.get("status") or "")
        if st == "active":
            active += 1
        elif st == "expired":
            expired += 1

        m = match_by_id.get(str(r["id"]))
        if m:
            scored += 1
            score = float(m["overall_score"])
            elig = str(m["eligibility_gate"])
            if score >= 70 and elig != "FAIL":
                strong_fits += 1
            if st == "active" and elig != "FAIL":
                candidate_top.append(
                    {
                        "id": str(r["id"]),
                        "title": str(r["title"]),
                        "company": str(r["company"]),
                        "region": str(r["region"]),
                        "workMode": str(r["work_mode"]),
                        "stipendText": str(r.get("stipend_text") or "Not specified"),
                        "deadline": str(r["deadline"]) if r.get("deadline") else None,
                        "sourceName": str(r["source_name"]),
                        "overallScore": score,
                        "fitBand": str(m["fit_band"]),
                        "eligibilityGate": elig,
                        "matchingSkills": json.loads(str(m.get("matching_skills_json") or "[]")),
                    }
                )

    candidate_top.sort(key=lambda x: x["overallScore"], reverse=True)
    top_matches = candidate_top[:6]

    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    upcoming_deadlines = sorted(
        (a for a in applications if a["deadline"] and a["deadline"] >= today and a["status"] not in ("rejected", "selected")),
        key=lambda a: a["deadline"] or "",
    )[:5]
    upcoming_interviews = sorted(
        (a for a in applications if a["nextInterviewAt"] and a["nextInterviewAt"] >= today),
        key=lambda a: a["nextInterviewAt"] or "",
    )[:5]

    checks = [
        bool(profile.get("academicYear")),
        bool(profile.get("graduationDate")),
        len(profile.get("skills") or []) >= 3,
        len(profile.get("projects") or []) >= 1,
        bool(profile.get("githubUrl") or profile.get("linkedinUrl")),
        len(profile.get("workAuthorization") or {}) >= 1,
    ]
    completeness_pct = int((sum(1 for c in checks if c) / 6) * 100 + 0.5)

    return {
        "user": ctx.user.__dict__,
        "profileCompletenessPct": completeness_pct,
        "counts": {
            "totalDiscovered": total,
            "activeInternships": active,
            "expiredInternships": expired,
            "scoredInternships": scored,
            "strongFits": strong_fits,
            "trackedApplications": len(applications),
            "followUpsDue": sum(1 for a in applications if a["needsFollowUp"]),
        },
        "topMatches": top_matches,
        "upcomingDeadlines": upcoming_deadlines,
        "upcomingInterviews": upcoming_interviews,
        "jobs": jobs,
        "providerOrder": creds.order,
        "aiLogs": ai_logs or [],
    }
