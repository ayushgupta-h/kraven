from __future__ import annotations

import asyncio
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from app.auth.session import UserContext, get_current_user_context
from app.discovery.classifier import expand_city_terms, extract_known_cities, matches_city_filter
from app.discovery.service import map_internship_row
from app.jobs.worker import enqueue_background_job
from app.matching.evaluator import get_match_for_internship, list_all_matches_for_user
from app.tracker.excel_export import export_selected_internships_excel

router = APIRouter(prefix="/api/internships", tags=["internships"])


class SweepBody(BaseModel):
    checkLive: bool = False


class ExportXlsxBody(BaseModel):
    internshipIds: list[str] = Field(default_factory=list, max_length=1000)


@router.get("")
async def list_internships(
    q: str = Query(default=""),
    domain: str = Query(default=""),
    region: str = Query(default=""),
    city: str = Query(default=""),
    workMode: str = Query(default=""),
    paid: str = Query(default=""),
    minStipend: str = Query(default="0"),
    duration: str = Query(default=""),
    skill: str = Query(default=""),
    experienceLevel: str = Query(default=""),
    deadlineBefore: str = Query(default=""),
    eligibility: str = Query(default=""),
    acceptingOnly: str = Query(default="false"),
    status: str = Query(default=""),
    sort: str = Query(default="score"),
    type: str | None = Query(default=None),
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    q_low = q.strip().lower()
    dur_low = duration.strip().lower()
    skill_low = skill.strip().lower()
    try:
        min_stipend_val = float(minStipend or "0") or 0.0
    except ValueError:
        min_stipend_val = 0.0
    accepting_bool = acceptingOnly == "true"

    db_q = ctx.db.table("kraven_internships").select("*").eq("user_id", ctx.user.id)
    if type in ("internship", "job"):
        db_q = db_q.eq("opportunity_type", type)

    raw_rows, matches, tracked_rows = await asyncio.gather(
        db_q.order("discovered_at", ascending=False).execute(),
        list_all_matches_for_user(ctx.user.id, ctx.access_token),
        ctx.db.table("kraven_applications").select("internship_id, status").eq("user_id", ctx.user.id).execute(),
    )

    tracked_map = {str(t["internship_id"]): str(t["status"]) for t in (tracked_rows or [])}
    items = []
    for r in raw_rows or []:
        mapped = map_internship_row(r)
        mapped["match"] = matches.get(mapped["id"])
        mapped["applicationStatus"] = tracked_map.get(mapped["id"])
        items.append(mapped)

    unfiltered_total = len(items)
    available_cities = extract_known_cities(items)
    q_terms = expand_city_terms(q_low) if q_low else []
    filtered = []
    for item in items:
        if q_low:
            hay = f"{item['title']} {item['company']} {item['location']} {' '.join(item['requiredSkills'])} {item['cleanedDescription'][:1000]}".lower()
            if q_low not in hay and not any(
                matches_city_filter(item["location"], item["title"], term) for term in q_terms
            ):
                continue
        if domain and not any(d.lower() == domain.lower() for d in item["domainTags"]):
            continue
        if region and item["region"].lower() != region.lower():
            if not (region.lower() == "remote" and item["workMode"] == "remote"):
                continue
        if city and not matches_city_filter(item["location"], item["title"], city):
            continue
        if workMode and item["workMode"] != workMode:
            continue
        if paid and item["isPaid"] != paid:
            continue
        if min_stipend_val > 0:
            val = item["stipendMax"] if item["stipendMax"] is not None else (item["stipendMin"] or 0)
            if val < min_stipend_val:
                continue
        if dur_low and dur_low not in item["duration"].lower():
            continue
        if skill_low:
            has_skill = any(skill_low in s.lower() for s in item["requiredSkills"]) or (
                skill_low in item["cleanedDescription"].lower()
            )
            if not has_skill:
                continue
        if experienceLevel and experienceLevel.lower() not in item["experienceLevel"].lower():
            continue
        if deadlineBefore:
            if not item["deadline"] or item["deadline"] > deadlineBefore:
                continue
        if eligibility:
            gate = (item["match"] or {}).get("eligibilityGate") or "UNSCORED"
            if gate != eligibility:
                continue
        if accepting_bool and (not item["isAcceptingApplications"] or item["status"] != "active"):
            continue
        if status and item["status"] != status:
            continue
        filtered.append(item)

    if sort == "score":
        filtered.sort(key=lambda x: (x["match"] or {}).get("overallScore", -1), reverse=True)
    elif sort == "deadline":
        filtered.sort(key=lambda x: x["deadline"] or "9999-12-31")
    elif sort == "stipend":
        filtered.sort(
            key=lambda x: x["stipendMax"] if x["stipendMax"] is not None else (x["stipendMin"] or 0),
            reverse=True,
        )
    else:
        filtered.sort(key=lambda x: x["discoveredAt"], reverse=True)

    return {
        "internships": filtered,
        "total": len(filtered),
        "unfilteredTotal": unfiltered_total,
        "availableCities": available_cities,
    }


@router.post("/sweep", status_code=202)
async def trigger_sweep(
    body: SweepBody | None = None,
    ctx: UserContext = Depends(get_current_user_context),
) -> JSONResponse:
    job = await enqueue_background_job(
        ctx.user.id,
        "expiry_sweep",
        {"checkLive": bool(body.checkLive) if body else False},
        ctx.access_token,
    )
    return JSONResponse({"job": job}, status_code=202)


@router.post("/export-xlsx")
async def export_xlsx(
    body: ExportXlsxBody,
    ctx: UserContext = Depends(get_current_user_context),
) -> Response:
    buf = await export_selected_internships_excel(ctx.user.id, body.internshipIds, ctx.access_token)
    return Response(
        content=buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="internops-opportunities.xlsx"'},
    )


@router.get("/{internship_id}")
async def get_internship(
    internship_id: str,
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    row = (
        await ctx.db.table("kraven_internships")
        .select("*")
        .eq("id", internship_id)
        .eq("user_id", ctx.user.id)
        .maybe_single()
        .execute()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Internship not found")

    internship = map_internship_row(row)
    match, application = await asyncio.gather(
        get_match_for_internship(ctx.user.id, internship_id, ctx.access_token),
        ctx.db.table("kraven_applications")
        .select("*")
        .eq("user_id", ctx.user.id)
        .eq("internship_id", internship_id)
        .maybe_single()
        .execute(),
    )
    return {"internship": internship, "match": match, "application": application}


@router.delete("/{internship_id}")
async def delete_internship(
    internship_id: str,
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, bool]:
    await ctx.db.table("kraven_internships").delete().eq("id", internship_id).eq("user_id", ctx.user.id).execute()
    return {"ok": True}
