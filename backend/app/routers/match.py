from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from app.auth.session import UserContext, get_current_user_context
from app.discovery.service import map_internship_row
from app.jobs.worker import enqueue_background_job
from app.matching.evaluator import evaluate_and_save_match

router = APIRouter(prefix="/api/match", tags=["match"])


class EvaluateBody(BaseModel):
    internshipId: str = Field(min_length=1)
    useAi: bool = True


class BatchBody(BaseModel):
    limit: int = 15
    opportunityType: str | None = None


@router.post("/evaluate")
async def evaluate_match(
    body: EvaluateBody,
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    row = (
        await ctx.db.table("kraven_internships")
        .select("*")
        .eq("id", body.internshipId)
        .eq("user_id", ctx.user.id)
        .maybe_single()
        .execute()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Internship not found")

    match = await evaluate_and_save_match(
        ctx.user.id,
        map_internship_row(row),
        body.useAi,
        ctx.access_token,
    )
    return {"match": match}


@router.post("/batch", status_code=202)
async def batch_match(
    body: BatchBody | None = None,
    ctx: UserContext = Depends(get_current_user_context),
) -> JSONResponse:
    limit = min(40, max(1, body.limit if body else 15))
    opp_type = (
        body.opportunityType
        if body and body.opportunityType in ("job", "internship")
        else None
    )
    job = await enqueue_background_job(
        ctx.user.id,
        "batch_match",
        {"limit": limit, "opportunityType": opp_type},
        ctx.access_token,
    )
    return JSONResponse({"job": job}, status_code=202)
