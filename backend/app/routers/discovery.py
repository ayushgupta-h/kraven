from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from app.auth.session import UserContext, get_current_user_context
from app.jobs.worker import enqueue_background_job
from app.security.rate_limiter import check_rate_limit

router = APIRouter(prefix="/api/discover", tags=["discover"])

SourceLiteral = Literal[
    "firecrawl",
    "greenhouse",
    "lever",
    "ashby",
    "remotive",
    "arbeitnow",
    "himalayas",
    "jobicy",
    "remoteok",
    "wwr",
]


class DiscoverBody(BaseModel):
    opportunityType: Literal["internship", "job"] = "internship"
    query: str = Field(default="", max_length=160)
    domains: list[str] = Field(default_factory=list)
    regions: list[str] = Field(default_factory=list)
    cities: list[str] = Field(default_factory=list)
    sources: list[SourceLiteral] = Field(
        default_factory=lambda: [
            "greenhouse",
            "lever",
            "ashby",
            "remotive",
            "arbeitnow",
            "himalayas",
            "jobicy",
            "remoteok",
            "wwr",
            "firecrawl",
        ],
        min_length=1,
    )
    customUrls: list[str] = Field(default_factory=list, max_length=6)


@router.post("", status_code=202)
async def start_discover(
    body: DiscoverBody,
    ctx: UserContext = Depends(get_current_user_context),
) -> JSONResponse:
    rl = check_rate_limit(f"discover:{ctx.user.id}", 8, 5 * 60 * 1000)
    if not rl.allowed:
        raise HTTPException(status_code=429, detail="Discovery rate limit reached. Please wait a few minutes.")

    payload = body.model_dump()
    payload["customUrls"] = [u.strip() for u in payload["customUrls"] if u.strip()]
    job = await enqueue_background_job(ctx.user.id, "discovery_run", payload, ctx.access_token)
    return JSONResponse({"job": job}, status_code=202)


@router.get("/runs")
async def list_runs(ctx: UserContext = Depends(get_current_user_context)) -> dict[str, Any]:
    runs = (
        await ctx.db.table("kraven_discovery_runs")
        .select(
            "id, query, domains_json, regions_json, sources_json, total_found, new_added, duplicates_skipped, expired_flagged, status, error, started_at, completed_at"
        )
        .eq("user_id", ctx.user.id)
        .order("started_at", ascending=False)
        .limit(15)
        .execute()
    )
    return {"runs": runs or []}
