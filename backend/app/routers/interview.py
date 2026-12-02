from __future__ import annotations

import asyncio
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from app.auth.session import UserContext, get_current_user_context
from app.discovery.service import map_internship_row
from app.interview.interview_service import (
    generate_interview_questions,
    list_interview_sessions,
    start_mock_interview,
    submit_interview_turn,
)
from app.profile.profile_service import get_or_create_profile

router = APIRouter(prefix="/api/interview", tags=["interview"])


class QuestionsBody(BaseModel):
    internshipId: str = Field(min_length=1)


class SessionBody(BaseModel):
    internshipId: str = Field(min_length=1)
    difficulty: Literal["Screening", "Technical", "Deep Dive", "Behavioral"] = "Technical"


class RespondBody(BaseModel):
    sessionId: str = Field(min_length=1)
    answer: str = Field(min_length=1, max_length=6000)
    finish: bool = False


async def _load_profile_and_internship(ctx: UserContext, internship_id: str) -> tuple[dict[str, Any], dict[str, Any]]:
    row, profile = await asyncio.gather(
        ctx.db.table("kraven_internships")
        .select("*")
        .eq("id", internship_id)
        .eq("user_id", ctx.user.id)
        .maybe_single()
        .execute(),
        get_or_create_profile(ctx.user.id, ctx.access_token),
    )
    if not row:
        raise HTTPException(status_code=404, detail="Internship not found")
    return profile, map_internship_row(row)


@router.post("/questions")
async def post_questions(
    body: QuestionsBody,
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    profile, internship = await _load_profile_and_internship(ctx, body.internshipId)
    return await generate_interview_questions(ctx.user.id, profile, internship, ctx.access_token)


@router.post("/session", status_code=201)
async def create_session(
    body: SessionBody,
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    profile, internship = await _load_profile_and_internship(ctx, body.internshipId)
    session = await start_mock_interview(
        user_id=ctx.user.id,
        profile=profile,
        internship=internship,
        difficulty=body.difficulty,
        access_token=ctx.access_token,
    )
    return {"session": session}


@router.post("/respond")
async def respond_turn(
    body: RespondBody,
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    try:
        session = await submit_interview_turn(
            user_id=ctx.user.id,
            session_id=body.sessionId,
            answer=body.answer,
            finish=body.finish,
            access_token=ctx.access_token,
        )
        return {"session": session}
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/sessions")
async def get_sessions(
    type: str | None = Query(default=None),
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    opp_type = type if type in ("job", "internship") else None
    sessions = await list_interview_sessions(ctx.user.id, opp_type, ctx.access_token)
    return {"sessions": sessions}
