from __future__ import annotations

import io
import json
import re
from datetime import datetime, timezone
from typing import Any

from docx import Document
from pydantic import BaseModel, Field, field_validator
from pypdf import PdfReader

from app.ai.orchestrator import complete_json
from app.ai.rag import index_profile_chunks
from app.db.client import get_db_client

KNOWN_TECH_SKILLS = [
    "Python", "TypeScript", "JavaScript", "React", "Next.js", "Node.js", "PyTorch",
    "TensorFlow", "LangChain", "LangGraph", "RAG", "LLM", "Generative AI", "OpenAI",
    "Hugging Face", "Transformers", "Scikit-learn", "Pandas", "NumPy", "SQL",
    "PostgreSQL", "MongoDB", "Redis", "Docker", "Kubernetes", "AWS", "GCP", "Azure",
    "FastAPI", "Django", "Flask", "Express", "GraphQL", "REST API", "Go", "Rust",
    "Java", "Spring Boot", "C++", "C", "Git", "Linux", "Tailwind CSS", "HTML", "CSS",
    "Machine Learning", "Deep Learning", "NLP", "Computer Vision", "Fine-tuning",
    "Vector Databases", "Pinecone", "Qdrant", "Spark", "Airflow", "dbt", "Snowflake",
    "Kafka", "CI/CD", "GitHub Actions", "Terraform", "CUDA",
]


class _OptListModel(BaseModel):
    @field_validator("*", mode="before")
    @classmethod
    def _none_to_default(cls, val: Any, info: Any) -> Any:
        if val is None and info.field_name in cls.model_fields:
            field_info = cls.model_fields[info.field_name]
            if field_info.default is not None:
                return field_info.default
        return val


class LanguageExtraction(_OptListModel):
    language: str = ""
    level: str = ""


class EducationExtraction(_OptListModel):
    degree: str = ""
    institution: str = ""
    major: str = ""
    startYear: str = ""
    endYear: str = ""
    gpa: str | None = None


class ProjectExtraction(_OptListModel):
    name: str = ""
    description: str = ""
    techStack: list[str] = Field(default_factory=list)
    url: str | None = None


class ExperienceExtraction(_OptListModel):
    title: str = ""
    company: str = ""
    duration: str = ""
    highlights: list[str] = Field(default_factory=list)


class ResumeExtraction(_OptListModel):
    headline: str = ""
    location: str = ""
    phone: str = ""
    academicYear: str = ""
    graduationDate: str = ""
    gpa: str = ""
    degree: str = ""
    institution: str = ""
    major: str = ""
    githubUrl: str = ""
    linkedinUrl: str = ""
    portfolioUrl: str = ""
    skills: list[str] = Field(default_factory=list)
    languages: list[LanguageExtraction] = Field(default_factory=list)
    education: list[EducationExtraction] = Field(default_factory=list)
    projects: list[ProjectExtraction] = Field(default_factory=list)
    experience: list[ExperienceExtraction] = Field(default_factory=list)
    targetDomains: list[str] = Field(default_factory=list)
    recommendedRoles: list[str] = Field(default_factory=list)


def _safe_json(raw: Any, fallback: Any) -> Any:
    if not raw or not isinstance(raw, str):
        return fallback
    try:
        return json.loads(raw)
    except Exception:
        return fallback


def _map_profile_row(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "userId": str(row.get("user_id") or ""),
        "headline": row.get("headline") or "",
        "phone": row.get("phone") or "",
        "location": row.get("location") or "",
        "academicYear": row.get("academic_year") or "",
        "graduationDate": row.get("graduation_date") or "",
        "gpa": row.get("gpa") or "",
        "degree": row.get("degree") or "",
        "institution": row.get("institution") or "",
        "major": row.get("major") or "",
        "githubUrl": row.get("github_url") or "",
        "linkedinUrl": row.get("linkedin_url") or "",
        "portfolioUrl": row.get("portfolio_url") or "",
        "workAuthorization": _safe_json(row.get("work_authorization_json"), {}),
        "languages": _safe_json(row.get("languages_json"), [{"language": "English", "level": "Professional"}]),
        "education": _safe_json(row.get("education_json"), []),
        "projects": _safe_json(row.get("projects_json"), []),
        "experience": _safe_json(row.get("experience_json"), []),
        "skills": _safe_json(row.get("skills_json"), []),
        "targetDomains": _safe_json(row.get("target_domains_json"), []),
        "targetRegions": _safe_json(row.get("target_regions_json"), []),
        "preferredWorkModes": _safe_json(row.get("preferred_work_modes_json"), []),
        "dealbreakers": _safe_json(row.get("dealbreakers_json"), []),
        "resumeFilename": row.get("resume_filename") or "",
        "resumeRawText": row.get("resume_raw_text") or "",
        "recommendedRoles": _safe_json(row.get("recommended_roles_json"), []),
        "updatedAt": str(row.get("updated_at") or ""),
    }


async def get_or_create_profile(user_id: str, access_token: str | None = None) -> dict[str, Any]:
    db = get_db_client(access_token)
    row = (
        await db.table("kraven_profiles")
        .select("*")
        .eq("user_id", user_id)
        .maybe_single()
        .execute()
    )
    if not row:
        now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        row = (
            await db.table("kraven_profiles")
            .upsert(
                {
                    "user_id": user_id,
                    "updated_at": now,
                    "target_domains_json": json.dumps(
                        ["AI/ML Engineering", "Generative AI", "Software Development"]
                    ),
                    "target_regions_json": json.dumps(["India", "Remote"]),
                    "preferred_work_modes_json": json.dumps(["remote", "hybrid", "onsite"]),
                    "languages_json": json.dumps([{"language": "English", "level": "Professional"}]),
                },
                on_conflict="user_id",
            )
            .select("*")
            .single()
            .execute()
        )
    return _map_profile_row(row)


async def save_profile(
    user_id: str,
    patch: dict[str, Any],
    access_token: str | None = None,
) -> dict[str, Any]:
    existing = await get_or_create_profile(user_id, access_token)
    merged = {**existing, **{k: v for k, v in patch.items() if v is not None}}
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    db = get_db_client(access_token)

    await (
        db.table("kraven_profiles")
        .update(
            {
                "headline": merged["headline"],
                "phone": merged["phone"],
                "location": merged["location"],
                "academic_year": merged["academicYear"],
                "graduation_date": merged["graduationDate"],
                "gpa": merged["gpa"],
                "degree": merged["degree"],
                "institution": merged["institution"],
                "major": merged["major"],
                "github_url": merged["githubUrl"],
                "linkedin_url": merged["linkedinUrl"],
                "portfolio_url": merged["portfolioUrl"],
                "work_authorization_json": json.dumps(merged["workAuthorization"]),
                "languages_json": json.dumps(merged["languages"]),
                "education_json": json.dumps(merged["education"]),
                "projects_json": json.dumps(merged["projects"]),
                "experience_json": json.dumps(merged["experience"]),
                "skills_json": json.dumps(merged["skills"]),
                "target_domains_json": json.dumps(merged["targetDomains"]),
                "target_regions_json": json.dumps(merged["targetRegions"]),
                "preferred_work_modes_json": json.dumps(merged["preferredWorkModes"]),
                "dealbreakers_json": json.dumps(merged["dealbreakers"]),
                "resume_filename": merged["resumeFilename"],
                "resume_raw_text": merged["resumeRawText"],
                "recommended_roles_json": json.dumps(merged["recommendedRoles"]),
                "updated_at": now,
            }
        )
        .eq("user_id", user_id)
        .execute()
    )
    saved = await get_or_create_profile(user_id, access_token)
    try:
        await index_profile_chunks(user_id, saved, access_token=access_token)
    except Exception:
        pass
    return saved


def deterministic_extract_resume(raw_text: str) -> dict[str, Any]:
    lower = raw_text.lower()
    skills = [
        s
        for s in KNOWN_TECH_SKILLS
        if re.search(rf"(?:^|[^a-z0-9]){re.escape(s.lower())}(?:$|[^a-z0-9])", lower, re.IGNORECASE)
    ]

    github_m = re.search(r"https?://(?:www\.)?github\.com/[A-Za-z0-9_-]+", raw_text, re.IGNORECASE)
    linkedin_m = re.search(r"https?://(?:www\.)?linkedin\.com/in/[A-Za-z0-9_-]+", raw_text, re.IGNORECASE)
    grad_m = re.search(
        r"(?:graduat(?:ion|ing)|expected|class of|batch)[:\s-]*((?:May|June|Dec|202\d)[^\n,;]{0,18})",
        raw_text,
        re.IGNORECASE,
    )
    gpa_m = re.search(r"(?:CGPA|GPA)[:\s]*([0-9]+\.[0-9]+(?:\s*/\s*(?:10|4\.0|4))?)", raw_text, re.IGNORECASE)

    recommended_roles: list[str] = []
    if any(s in skills for s in ("PyTorch", "TensorFlow", "LLM", "RAG", "LangChain", "Generative AI")):
        recommended_roles.extend(["Generative AI Intern", "AI/ML Engineering Intern"])
    if any(s in skills for s in ("React", "Next.js", "TypeScript", "Tailwind CSS")):
        recommended_roles.extend(["Full-Stack Developer Intern", "Frontend Engineering Intern"])
    if any(s in skills for s in ("FastAPI", "Node.js", "Go", "PostgreSQL", "SQL")):
        recommended_roles.extend(["Backend Engineering Intern", "Software Development Intern"])
    if not recommended_roles:
        recommended_roles.append("Software Development Intern")

    return {
        "headline": "",
        "location": "",
        "phone": "",
        "academicYear": "",
        "graduationDate": grad_m.group(1).strip() if grad_m else "",
        "gpa": gpa_m.group(1).strip() if gpa_m else "",
        "degree": "",
        "institution": "",
        "major": "",
        "githubUrl": github_m.group(0) if github_m else "",
        "linkedinUrl": linkedin_m.group(0) if linkedin_m else "",
        "portfolioUrl": "",
        "skills": skills,
        "languages": [{"language": "English", "level": "Professional"}],
        "education": [],
        "projects": [],
        "experience": [],
        "targetDomains": [],
        "recommendedRoles": recommended_roles,
    }


def extract_text_from_uploaded_file(content: bytes, filename: str) -> str:
    lower = filename.lower()
    if lower.endswith(".pdf"):
        reader = PdfReader(io.BytesIO(content))
        return "\n".join((page.extract_text() or "") for page in reader.pages).strip()
    if lower.endswith(".docx"):
        doc = Document(io.BytesIO(content))
        return "\n".join(p.text for p in doc.paragraphs).strip()
    if lower.endswith((".txt", ".md")):
        return content.decode("utf-8", errors="replace").strip()
    raise ValueError("Unsupported file format. Please upload a .pdf, .docx, .txt, or .md resume.")


async def parse_resume_with_ai(
    user_id: str,
    raw_text: str,
    access_token: str | None = None,
) -> tuple[dict[str, Any], str]:
    fallback = deterministic_extract_resume(raw_text)
    try:
        data, provider, model = await complete_json(
            user_id=user_id,
            access_token=access_token,
            task_type="resume_parse",
            system_prompt=(
                "You extract structured student & candidate resume data strictly from the provided resume text. "
                "Never invent degrees, employers, GPA, graduation dates, or URLs not present in the resume. "
                "Suggest 3-6 suitable internship role titles based strictly on the skills and projects found."
            ),
            user_prompt=(
                'Extract JSON with keys: headline, location, phone, academicYear (e.g. "3rd Year Undergraduate", '
                '"Final Year B.Tech", "Masters Year 1"), graduationDate, gpa, degree, institution, major, githubUrl, '
                "linkedinUrl, portfolioUrl, skills (string[]), languages ([{language, level}]), education "
                "([{degree, institution, major, startYear, endYear, gpa}]), projects ([{name, description, techStack, url}]), "
                "experience ([{title, company, duration, highlights}]), targetDomains (choose from: AI/ML Engineering, "
                "Generative AI, Data Science, Software Development, Full-Stack Development, Backend Engineering, "
                "Research Internships, Open-Source Internships), recommendedRoles (string[]).\n\n"
                f"<resume_text>\n{raw_text[:12000]}\n</resume_text>"
            ),
            schema=ResumeExtraction,
            temperature=0.1,
            max_tokens=2500,
        )
        dump = data.model_dump()
        merged_skills = list(dict.fromkeys([*dump.get("skills", []), *fallback["skills"]]))
        dump["skills"] = merged_skills
        dump["githubUrl"] = dump.get("githubUrl") or fallback["githubUrl"]
        dump["linkedinUrl"] = dump.get("linkedinUrl") or fallback["linkedinUrl"]
        return dump, f"{provider} ({model})"
    except Exception:
        return fallback, "deterministic"
