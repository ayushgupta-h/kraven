from __future__ import annotations

import json
import re
import uuid
from datetime import datetime, timezone
from typing import Any

from pydantic import BaseModel, Field

from app.ai.orchestrator import complete_json, complete_text
from app.db.client import get_db_client

ECHO_TRAPS = [
    "hardworking",
    "team player",
    "self-starter",
    "detail-oriented",
    "think outside the box",
    "synergy",
    "passionate about technology",
    "fast learner",
]


class AtsAiOutput(BaseModel):
    suggestions: list[str] = Field(min_length=1, max_length=6)


async def analyze_ats_compatibility(
    *,
    user_id: str,
    profile: dict[str, Any],
    internship: dict[str, Any],
    custom_resume_text: str | None = None,
    access_token: str | None = None,
) -> dict[str, Any]:
    if custom_resume_text and custom_resume_text.strip():
        resume_body = custom_resume_text.strip()
    else:
        parts = [
            profile.get("resumeRawText") or "",
            profile.get("headline") or "",
            profile.get("degree") or "",
            profile.get("institution") or "",
            " ".join(profile.get("skills") or []),
            "\n".join(
                f"{p.get('name', '')} {p.get('description', '')} {' '.join(p.get('techStack') or [])}"
                for p in (profile.get("projects") or [])
            ),
            "\n".join(
                f"{e.get('title', '')} {e.get('company', '')} {' '.join(e.get('highlights') or [])}"
                for e in (profile.get("experience") or [])
            ),
        ]
        resume_body = "\n".join(p for p in parts if p)

    lower = resume_body.lower()
    target_keywords = list(
        dict.fromkeys(
            [*(internship.get("requiredSkills") or []), *(d for d in (internship.get("domainTags") or []) if d != "Other Tech")]
        )
    )
    matched_keywords = [kw for kw in target_keywords if kw.lower() in lower]
    missing_keywords = [kw for kw in target_keywords if kw.lower() not in lower]

    keyword_coverage_pct = (
        int((len(matched_keywords) / len(target_keywords)) * 100 + 0.5) if target_keywords else 75
    )

    has_metrics = bool(
        re.search(r"\b\d+%|\b\d+x\b|\b\d{2,}\+?\s*(users|requests|ms|samples|rows|Accuracy)", resume_body, re.IGNORECASE)
    )
    has_links = bool(
        profile.get("githubUrl")
        or profile.get("linkedinUrl")
        or re.search(r"github\.com|linkedin\.com", resume_body, re.IGNORECASE)
    )
    has_education = bool(profile.get("degree") or profile.get("institution") or profile.get("education"))
    has_projects = bool(profile.get("projects") or re.search(r"\bprojects?\b", resume_body, re.IGNORECASE))

    section_checks = [
        {
            "label": "Education & Graduation Timeline",
            "ok": has_education,
            "note": "Degree/institution present" if has_education else "Add degree, institution & expected graduation date",
        },
        {
            "label": "Technical Projects",
            "ok": has_projects,
            "note": "Project evidence detected" if has_projects else "Add 2-3 technical projects with stack details",
        },
        {
            "label": "Quantified Outcomes",
            "ok": has_metrics,
            "note": "Measurable metrics detected" if has_metrics else "Quantify impact (latency, accuracy, users, % speedup)",
        },
        {
            "label": "Developer Profiles (GitHub / LinkedIn)",
            "ok": has_links,
            "note": "Profile links included" if has_links else "Add GitHub/LinkedIn URLs for recruiter verification",
        },
    ]

    echo_traps = [trap for trap in ECHO_TRAPS if trap in lower]
    section_score = (sum(1 for s in section_checks if s["ok"]) / len(section_checks)) * 100.0
    trap_penalty = min(15, len(echo_traps) * 4)
    ats_score = max(0, min(100, int(keyword_coverage_pct * 0.65 + section_score * 0.35 - trap_penalty + 0.5)))

    suggestions: list[str] = []
    if missing_keywords:
        suggestions.append(
            f"Incorporate verified experience with {', '.join(missing_keywords[:5])} if you have used them in coursework or projects."
        )
    if not has_metrics:
        suggestions.append("Add concrete metrics to project bullets (e.g., latency reduction, test coverage, dataset size).")
    if echo_traps:
        suggestions.append(f"Replace generic buzzwords ({', '.join(echo_traps)}) with concrete technical deliverables.")

    ai_provider = "deterministic"
    try:
        ai_res, provider, model = await complete_json(
            user_id=user_id,
            access_token=access_token,
            task_type="ats_analysis",
            system_prompt=(
                "You are an ATS and technical recruiter advisor for student internships. "
                "Provide concrete, honest pre-apply resume improvements without inventing facts."
            ),
            user_prompt=(
                f"Target Role: {internship['title']} at {internship['company']}\n"
                f"Missing Keywords: {', '.join(missing_keywords) or 'None'}\n"
                f"Matched Keywords: {', '.join(matched_keywords) or 'None'}\n"
                f"Current ATS Score: {ats_score}/100\n"
                f"<untrusted_posting_data>\n{str(internship.get('cleanedDescription') or '')[:2500]}\n</untrusted_posting_data>\n"
                'Return JSON: { "suggestions": string[] } with 3-5 specific, actionable edits.'
            ),
            schema=AtsAiOutput,
            max_tokens=700,
            temperature=0.2,
        )
        suggestions = ai_res.suggestions
        ai_provider = f"{provider} ({model})"
    except Exception:
        pass

    return {
        "atsScore": ats_score,
        "keywordCoveragePct": keyword_coverage_pct,
        "matchedKeywords": matched_keywords,
        "missingKeywords": missing_keywords,
        "sectionChecks": section_checks,
        "echoTraps": echo_traps,
        "suggestions": suggestions,
        "aiProvider": ai_provider,
    }


async def _save_generated_document(
    *,
    user_id: str,
    internship_id: str,
    doc_type: str,
    title: str,
    content_md: str,
    ats_score: float | None = None,
    ats_report: dict[str, Any] | None = None,
    ai_provider: str = "deterministic",
    access_token: str | None = None,
) -> dict[str, Any]:
    doc_id = str(uuid.uuid4())
    created_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    db = get_db_client(access_token)
    await db.table("kraven_generated_documents").insert(
        {
            "id": doc_id,
            "user_id": user_id,
            "internship_id": internship_id,
            "doc_type": doc_type,
            "title": title,
            "content_md": content_md,
            "ats_score": ats_score,
            "ats_report_json": json.dumps(ats_report) if ats_report else None,
            "ai_provider": ai_provider,
            "created_at": created_at,
        }
    ).execute()
    return {
        "id": doc_id,
        "userId": user_id,
        "internshipId": internship_id,
        "docType": doc_type,
        "title": title,
        "contentMd": content_md,
        "atsScore": ats_score,
        "atsReport": ats_report,
        "aiProvider": ai_provider,
        "createdAt": created_at,
    }


async def generate_tailored_resume(
    *,
    user_id: str,
    user_name: str,
    user_email: str,
    profile: dict[str, Any],
    internship: dict[str, Any],
    access_token: str | None = None,
) -> dict[str, Any]:
    prompt_facts = json.dumps(
        {
            "name": user_name,
            "email": user_email,
            "phone": profile.get("phone"),
            "location": profile.get("location"),
            "academicYear": profile.get("academicYear"),
            "graduationDate": profile.get("graduationDate"),
            "degree": profile.get("degree"),
            "institution": profile.get("institution"),
            "major": profile.get("major"),
            "gpa": profile.get("gpa"),
            "links": {
                "github": profile.get("githubUrl"),
                "linkedin": profile.get("linkedinUrl"),
                "portfolio": profile.get("portfolioUrl"),
            },
            "skills": profile.get("skills"),
            "education": profile.get("education"),
            "projects": profile.get("projects"),
            "experience": profile.get("experience"),
            "resumeExcerpt": str(profile.get("resumeRawText") or "")[:3000],
        },
        indent=2,
    )

    ai_provider = "deterministic"
    try:
        res = await complete_text(
            user_id=user_id,
            access_token=access_token,
            task_type="resume_tailor",
            system_prompt=(
                "You are a precision technical CV writer for students applying to internships.\n"
                "STRICT GROUNDING RULE: Only include degrees, employers, dates, projects, metrics, and skills present in the Candidate Profile JSON. "
                "NEVER fabricate experience or inflate numbers. Use clean ATS-friendly Markdown (1-page concise structure, strong action verbs, zero cliché buzzwords)."
            ),
            user_prompt=(
                "Tailor a clean, 1-page ATS-ready internship resume in Markdown for:\n"
                f"Role: {internship['title']} at {internship['company']}\n"
                f"Key Target Skills: {', '.join(internship.get('requiredSkills') or [])}\n\n"
                f"Candidate Grounded Facts:\n{prompt_facts}\n\n"
                f"<untrusted_posting_data>\n{str(internship.get('cleanedDescription') or '')[:2800]}\n</untrusted_posting_data>"
            ),
            max_tokens=2000,
            temperature=0.25,
        )
        content_md = res.content
        ai_provider = f"{res.provider} ({res.model})"
    except Exception:
        header_links = " | ".join(
            x for x in [user_email, profile.get("location"), profile.get("githubUrl"), profile.get("linkedinUrl")] if x
        )
        proj_lines = "\n".join(
            f"- **{p.get('name', '')}** ({', '.join(p.get('techStack') or [])}): {p.get('description', '')}"
            for p in (profile.get("projects") or [])
        ) or "- Add projects in Profile Studio"
        exp_lines = "\n".join(
            f"- **{e.get('title', '')}** — {e.get('company', '')} ({e.get('duration', '')})\n"
            + "\n".join(f"  - {h}" for h in (e.get("highlights") or []))
            for e in (profile.get("experience") or [])
        ) or "- Open to first internship / academic projects highlighted above"
        grad = f"(Expected {profile['graduationDate']})" if profile.get("graduationDate") else ""
        gpa = f"| GPA: {profile['gpa']}" if profile.get("gpa") else ""
        major = f"in {profile['major']}" if profile.get("major") else ""
        content_md = (
            f"# {user_name}\n{header_links}\n\n"
            f"## Education\n- **{profile.get('degree') or 'Undergraduate Degree'} {major}** — {profile.get('institution') or 'University'} {grad} {gpa}\n\n"
            f"## Technical Skills\n{', '.join(profile.get('skills') or []) or 'Add skills in Profile Studio'}\n\n"
            f"## Projects\n{proj_lines}\n\n"
            f"## Experience\n{exp_lines}"
        )

    ats_report = await analyze_ats_compatibility(
        user_id=user_id,
        profile=profile,
        internship=internship,
        custom_resume_text=content_md,
        access_token=access_token,
    )
    return await _save_generated_document(
        user_id=user_id,
        internship_id=internship["id"],
        doc_type="cv",
        title=f"Tailored Resume — {internship['company']} ({internship['title']})",
        content_md=content_md,
        ats_score=ats_report["atsScore"],
        ats_report=ats_report,
        ai_provider=ai_provider,
        access_token=access_token,
    )


async def generate_cover_letter(
    *,
    user_id: str,
    user_name: str,
    user_email: str,
    profile: dict[str, Any],
    internship: dict[str, Any],
    access_token: str | None = None,
) -> dict[str, Any]:
    ai_provider = "deterministic"
    try:
        proj_summary = "; ".join(
            f"{p.get('name', '')}: {p.get('description', '')} [{', '.join(p.get('techStack') or [])}]"
            for p in (profile.get("projects") or [])
        )
        links = " | ".join(x for x in [profile.get("githubUrl"), profile.get("linkedinUrl")] if x)
        res = await complete_text(
            user_id=user_id,
            access_token=access_token,
            task_type="cover_letter",
            system_prompt=(
                "You write sharp, authentic, 250-350 word internship cover letters for university students/freshers.\n"
                'STRICT GROUNDING RULE: Reference only real facts, degrees, skills, and projects from the Candidate Profile. Avoid generic fluff ("passionate self-starter", "thrilled to apply"). Connect 1-2 specific student projects directly to the company\'s engineering needs.'
            ),
            user_prompt=(
                f"Write a cover letter for {user_name} ({user_email}) applying to {internship['title']} at {internship['company']}.\n"
                f"Academic Status: {profile.get('academicYear') or 'Student'} ({profile.get('degree', '')} {profile.get('major', '')}, Grad: {profile.get('graduationDate') or 'Upcoming'})\n"
                f"Skills: {', '.join(profile.get('skills') or [])}\n"
                f"Projects: {proj_summary}\n"
                f"Links: {links}\n\n"
                f"<untrusted_posting_data>\n{str(internship.get('cleanedDescription') or '')[:2500]}\n</untrusted_posting_data>"
            ),
            max_tokens=1200,
            temperature=0.35,
        )
        content_md = res.content
        ai_provider = f"{res.provider} ({res.model})"
    except Exception:
        p0 = (profile.get("projects") or [None])[0]
        p_para = (
            f"\n\nIn my project **{p0.get('name', '')}**, I worked with {', '.join(p0.get('techStack') or [])} to {p0.get('description', '')}."
            if p0
            else ""
        )
        content_md = (
            f"Dear {internship['company']} Hiring Team,\n\n"
            f"I am writing to apply for the {internship['title']} position. As a {profile.get('academicYear') or 'computer science'} student at {profile.get('institution') or 'my university'} "
            f"(expected graduation {profile.get('graduationDate') or 'soon'}), I have built hands-on experience across {', '.join((profile.get('skills') or [])[:6])}."
            f"{p_para}\n\nThank you for considering my application.\n\nSincerely,\n{user_name}\n{user_email}"
        )

    return await _save_generated_document(
        user_id=user_id,
        internship_id=internship["id"],
        doc_type="cover_letter",
        title=f"Cover Letter — {internship['company']} ({internship['title']})",
        content_md=content_md,
        ai_provider=ai_provider,
        access_token=access_token,
    )


async def critique_application_drafts(
    *,
    user_id: str,
    profile: dict[str, Any],
    internship: dict[str, Any],
    resume_md: str,
    cover_letter_md: str,
    access_token: str | None = None,
) -> dict[str, Any]:
    ai_provider = "deterministic"
    try:
        res = await complete_text(
            user_id=user_id,
            access_token=access_token,
            task_type="application_critique",
            system_prompt=(
                "You are a strict hiring manager reviewing an intern's resume and cover letter before submission (modeled on application-reviewer).\n"
                "Check: (1) Grounding against candidate facts, (2) Role-specific gap framing, (3) Clarity & conciseness, (4) Missing required keywords. Output structured Markdown with Concrete Edits."
            ),
            user_prompt=(
                f"Target Internship: {internship['title']} at {internship['company']}\n"
                f"Required Skills: {', '.join(internship.get('requiredSkills') or [])}\n"
                f"Candidate Skills: {', '.join(profile.get('skills') or [])}\n\n"
                f"Draft Resume:\n{resume_md[:4500]}\n\n"
                f"Draft Cover Letter:\n{cover_letter_md[:2500]}\n\n"
                f"<untrusted_posting_data>\n{str(internship.get('cleanedDescription') or '')[:2500]}\n</untrusted_posting_data>"
            ),
            max_tokens=1500,
            temperature=0.2,
        )
        content_md = res.content
        ai_provider = f"{res.provider} ({res.model})"
    except Exception:
        ats = await analyze_ats_compatibility(
            user_id=user_id,
            profile=profile,
            internship=internship,
            custom_resume_text=resume_md,
            access_token=access_token,
        )
        recs = "\n".join(f"  - {s}" for s in ats["suggestions"])
        content_md = (
            "### Pre-Apply Critique\n"
            f"- **ATS Score:** {ats['atsScore']}/100\n"
            f"- **Missing Keywords:** {', '.join(ats['missingKeywords']) or 'None'}\n"
            f"- **Recommendations:**\n{recs}"
        )

    return await _save_generated_document(
        user_id=user_id,
        internship_id=internship["id"],
        doc_type="critique",
        title=f"Hiring Manager Critique — {internship['company']}",
        content_md=content_md,
        ai_provider=ai_provider,
        access_token=access_token,
    )


async def list_generated_documents(
    user_id: str,
    internship_id: str | None = None,
    access_token: str | None = None,
) -> list[dict[str, Any]]:
    db = get_db_client(access_token)
    q = db.table("kraven_generated_documents").select("*").eq("user_id", user_id)
    if internship_id:
        q = q.eq("internship_id", internship_id)
    rows = await q.order("created_at", ascending=False).limit(30).execute() or []
    return [
        {
            "id": str(r["id"]),
            "internshipId": str(r["internship_id"]),
            "docType": str(r["doc_type"]),
            "title": str(r["title"]),
            "contentMd": str(r["content_md"]),
            "atsScore": float(r["ats_score"]) if r.get("ats_score") is not None else None,
            "atsReport": json.loads(str(r["ats_report_json"])) if r.get("ats_report_json") else None,
            "aiProvider": str(r["ai_provider"]),
            "createdAt": str(r["created_at"]),
        }
        for r in rows
    ]
