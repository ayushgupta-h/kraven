from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile, status
from pydantic import BaseModel, Field

from app.auth.session import UserContext, get_current_user_context
from app.profile.profile_service import (
    extract_text_from_uploaded_file,
    get_or_create_profile,
    parse_resume_with_ai,
    save_profile,
)
from app.security.rate_limiter import check_rate_limit

router = APIRouter(prefix="/api/profile", tags=["profile"])

_MAX_FILE_BYTES = 5 * 1024 * 1024


class LanguageBody(BaseModel):
    language: str
    level: str = ""


class EducationBody(BaseModel):
    degree: str
    institution: str
    major: str = ""
    startYear: str = ""
    endYear: str = ""
    gpa: str | None = None


class ProjectBody(BaseModel):
    name: str
    description: str
    techStack: list[str] = Field(default_factory=list)
    url: str | None = None


class ExperienceBody(BaseModel):
    title: str
    company: str
    duration: str = ""
    highlights: list[str] = Field(default_factory=list)


class ProfileUpdateBody(BaseModel):
    headline: str | None = Field(default=None, max_length=200)
    phone: str | None = Field(default=None, max_length=40)
    location: str | None = Field(default=None, max_length=120)
    academicYear: str | None = Field(default=None, max_length=80)
    graduationDate: str | None = Field(default=None, max_length=60)
    gpa: str | None = Field(default=None, max_length=30)
    degree: str | None = Field(default=None, max_length=120)
    institution: str | None = Field(default=None, max_length=160)
    major: str | None = Field(default=None, max_length=120)
    githubUrl: str | None = Field(default=None, max_length=300)
    linkedinUrl: str | None = Field(default=None, max_length=300)
    portfolioUrl: str | None = Field(default=None, max_length=300)
    workAuthorization: dict[str, str] | None = None
    languages: list[LanguageBody] | None = None
    education: list[EducationBody] | None = None
    projects: list[ProjectBody] | None = None
    experience: list[ExperienceBody] | None = None
    skills: list[str] | None = None
    targetDomains: list[str] | None = None
    targetRegions: list[str] | None = None
    preferredWorkModes: list[str] | None = None
    dealbreakers: list[str] | None = None
    recommendedRoles: list[str] | None = None


@router.get("")
async def get_profile(ctx: UserContext = Depends(get_current_user_context)) -> dict[str, Any]:
    profile = await get_or_create_profile(ctx.user.id, ctx.access_token)
    return {"profile": profile}


@router.put("")
async def put_profile(
    body: ProfileUpdateBody,
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    patch = body.model_dump(exclude_none=True)
    profile = await save_profile(ctx.user.id, patch, ctx.access_token)
    return {"profile": profile}


@router.post("/parse-resume")
async def parse_resume(
    request: Request,
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    rl = check_rate_limit(f"profile:parse:{ctx.user.id}", 10, 5 * 60 * 1000)
    if not rl.allowed:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Rate limit exceeded for resume parsing.")

    form = await request.form()
    file = form.get("file")
    pasted_text = form.get("text")

    raw_text = ""
    filename = "pasted-resume.txt"

    if isinstance(file, UploadFile) or (hasattr(file, "read") and hasattr(file, "filename")):
        content = await file.read()  # type: ignore[union-attr]
        if len(content) > _MAX_FILE_BYTES:
            raise HTTPException(status_code=400, detail="File exceeds 5MB maximum limit.")
        filename = getattr(file, "filename", None) or "uploaded-resume"
        try:
            raw_text = extract_text_from_uploaded_file(content, filename)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    elif isinstance(pasted_text, str) and len(pasted_text.strip()) > 20:
        raw_text = pasted_text.strip()
    else:
        raise HTTPException(status_code=400, detail="Please upload a PDF/DOCX/TXT/MD file or paste resume text.")

    if len(raw_text) < 30:
        raise HTTPException(status_code=400, detail="Could not extract readable text from the uploaded resume.")

    existing = await get_or_create_profile(ctx.user.id, ctx.access_token)
    extracted, ai_provider = await parse_resume_with_ai(ctx.user.id, raw_text, ctx.access_token)

    updated = await save_profile(
        ctx.user.id,
        {
            "headline": extracted.get("headline") or existing["headline"],
            "phone": extracted.get("phone") or existing["phone"],
            "location": extracted.get("location") or existing["location"],
            "academicYear": extracted.get("academicYear") or existing["academicYear"],
            "graduationDate": extracted.get("graduationDate") or existing["graduationDate"],
            "gpa": extracted.get("gpa") or existing["gpa"],
            "degree": extracted.get("degree") or existing["degree"],
            "institution": extracted.get("institution") or existing["institution"],
            "major": extracted.get("major") or existing["major"],
            "githubUrl": extracted.get("githubUrl") or existing["githubUrl"],
            "linkedinUrl": extracted.get("linkedinUrl") or existing["linkedinUrl"],
            "portfolioUrl": extracted.get("portfolioUrl") or existing["portfolioUrl"],
            "skills": extracted["skills"] if extracted.get("skills") else existing["skills"],
            "languages": extracted["languages"] if extracted.get("languages") else existing["languages"],
            "education": extracted["education"] if extracted.get("education") else existing["education"],
            "projects": extracted["projects"] if extracted.get("projects") else existing["projects"],
            "experience": extracted["experience"] if extracted.get("experience") else existing["experience"],
            "targetDomains": extracted["targetDomains"] if extracted.get("targetDomains") else existing["targetDomains"],
            "recommendedRoles": extracted["recommendedRoles"] if extracted.get("recommendedRoles") else existing["recommendedRoles"],
            "resumeFilename": filename,
            "resumeRawText": raw_text,
        },
        ctx.access_token,
    )

    return {
        "profile": updated,
        "aiProvider": ai_provider,
        "extractedCharacters": len(raw_text),
    }
