from __future__ import annotations

import asyncio
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from app.assistant.assistant_service import (
    analyze_ats_compatibility,
    critique_application_drafts,
    generate_cover_letter,
    generate_tailored_resume,
    list_generated_documents,
)
from app.assistant.tailoring_agent import run_grounded_tailoring_agent
from app.auth.session import UserContext, get_current_user_context
from app.discovery.service import map_internship_row
from app.profile.profile_service import get_or_create_profile

router = APIRouter(prefix="/api/assistant", tags=["assistant"])


class InternshipOnlyBody(BaseModel):
    internshipId: str = Field(min_length=1)


class AtsBody(BaseModel):
    internshipId: str = Field(min_length=1)
    resumeText: str | None = None


class CritiqueBody(BaseModel):
    internshipId: str = Field(min_length=1)
    resumeMd: str = ""
    coverLetterMd: str = ""


class AgentTailorBody(BaseModel):
    internshipId: str = Field(min_length=1)
    docType: Literal["cv", "cover_letter"] = "cv"
    maxRevisions: int = Field(default=1, ge=0, le=2)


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


@router.get("/documents")
async def get_documents(
    internshipId: str | None = Query(default=None),
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    docs = await list_generated_documents(ctx.user.id, internshipId or None, ctx.access_token)
    return {"documents": docs}


@router.post("/ats")
async def run_ats(
    body: AtsBody,
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    profile, internship = await _load_profile_and_internship(ctx, body.internshipId)
    report = await analyze_ats_compatibility(
        user_id=ctx.user.id,
        profile=profile,
        internship=internship,
        custom_resume_text=body.resumeText,
        access_token=ctx.access_token,
    )
    return {"report": report}


@router.post("/resume")
async def run_resume(
    body: InternshipOnlyBody,
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    profile, internship = await _load_profile_and_internship(ctx, body.internshipId)
    doc = await generate_tailored_resume(
        user_id=ctx.user.id,
        user_name=ctx.user.name,
        user_email=ctx.user.email,
        profile=profile,
        internship=internship,
        access_token=ctx.access_token,
    )
    return {"document": doc}


@router.post("/cover-letter")
async def run_cover_letter(
    body: InternshipOnlyBody,
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    profile, internship = await _load_profile_and_internship(ctx, body.internshipId)
    doc = await generate_cover_letter(
        user_id=ctx.user.id,
        user_name=ctx.user.name,
        user_email=ctx.user.email,
        profile=profile,
        internship=internship,
        access_token=ctx.access_token,
    )
    return {"document": doc}


@router.post("/critique")
async def run_critique(
    body: CritiqueBody,
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    profile, internship = await _load_profile_and_internship(ctx, body.internshipId)
    doc = await critique_application_drafts(
        user_id=ctx.user.id,
        profile=profile,
        internship=internship,
        resume_md=body.resumeMd or str(profile.get("resumeRawText") or ""),
        cover_letter_md=body.coverLetterMd,
        access_token=ctx.access_token,
    )
    return {"document": doc}


@router.post("/agent-tailor")
async def run_agent_tailor(
    body: AgentTailorBody,
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    profile, internship = await _load_profile_and_internship(ctx, body.internshipId)
    doc = await run_grounded_tailoring_agent(
        user_id=ctx.user.id,
        user_name=ctx.user.name,
        user_email=ctx.user.email,
        profile=profile,
        internship=internship,
        doc_type=body.docType,
        max_revisions=body.maxRevisions,
        access_token=ctx.access_token,
        use_llm=True,
    )
    return {"document": doc}
