from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel

from app.auth.session import UserContext, get_current_user_context
from app.roadmap.roadmap_service import generate_skill_gap_roadmap, get_latest_roadmap

router = APIRouter(prefix="/api/roadmap", tags=["roadmap"])


class AnalyzeBody(BaseModel):
    opportunityType: str = "internship"


@router.get("")
async def get_roadmap(
    type: str | None = Query(default=None),
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    opp_type = type if type in ("job", "internship") else None
    snapshot = await get_latest_roadmap(ctx.user.id, opp_type, ctx.access_token)
    return {"snapshot": snapshot}


@router.post("/analyze")
async def analyze_roadmap(
    body: AnalyzeBody | None = None,
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    opp_type = "job" if body and body.opportunityType == "job" else "internship"
    snapshot = await generate_skill_gap_roadmap(ctx.user.id, opp_type, ctx.access_token)
    return {"snapshot": snapshot}
