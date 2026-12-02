from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from app.auth.session import UserContext, get_current_user_context
from app.jobs.worker import get_background_job, list_background_jobs

router = APIRouter(prefix="/api/jobs", tags=["jobs"])


@router.get("")
async def list_jobs(ctx: UserContext = Depends(get_current_user_context)) -> dict[str, Any]:
    jobs = await list_background_jobs(ctx.user.id, 15, ctx.access_token)
    return {"jobs": jobs}


@router.get("/{job_id}")
async def get_job(job_id: str, ctx: UserContext = Depends(get_current_user_context)) -> dict[str, Any]:
    job = await get_background_job(ctx.user.id, job_id, ctx.access_token)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return {"job": job}
