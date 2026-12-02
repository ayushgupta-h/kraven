from __future__ import annotations

import asyncio
import json
import uuid
from datetime import datetime, timezone
from typing import Any

from pydantic import BaseModel, Field

from app.ai.orchestrator import complete_json
from app.db.client import get_db_client
from app.profile.profile_service import get_or_create_profile


class _PhaseModel(BaseModel):
    phase: str
    duration: str
    focusSkills: list[str]
    outcomes: list[str]
    resources: list[str]


class _ProjectModel(BaseModel):
    title: str
    skillsCovered: list[str]
    description: str
    deliverable: str


class _RoadmapAiSchema(BaseModel):
    roadmap: list[_PhaseModel] = Field(min_length=2, max_length=5)
    recommendedProjects: list[_ProjectModel] = Field(min_length=2, max_length=4)


async def generate_skill_gap_roadmap(
    user_id: str,
    opportunity_type: str = "internship",
    access_token: str | None = None,
) -> dict[str, Any]:
    profile = await get_or_create_profile(user_id, access_token)
    db = get_db_client(access_token)

    internship_rows, match_rows, app_rows = await asyncio.gather(
        db.table("kraven_internships")
        .select("id, title, company, required_skills_json")
        .eq("user_id", user_id)
        .eq("opportunity_type", opportunity_type)
        .execute(),
        db.table("kraven_match_evaluations")
        .select("internship_id, overall_score, missing_skills_json, eligibility_gate, language_gate")
        .eq("user_id", user_id)
        .execute(),
        db.table("kraven_applications").select("id, internship_id").eq("user_id", user_id).execute(),
    )

    match_by_id = {str(m["internship_id"]): m for m in (match_rows or [])}
    app_by_id = {str(a["internship_id"]): str(a["id"]) for a in (app_rows or [])}

    candidate_rows: list[dict[str, Any]] = []
    for r in internship_rows or []:
        rid = str(r["id"])
        m = match_by_id.get(rid) or {}
        app_id = app_by_id.get(rid)
        score = float(m["overall_score"]) if m.get("overall_score") is not None else None
        if app_id or (score is not None and score >= 45):
            candidate_rows.append(
                {
                    "id": rid,
                    "title": r["title"],
                    "company": r["company"],
                    "required_skills_json": r.get("required_skills_json"),
                    "overall_score": score,
                    "missing_skills_json": m.get("missing_skills_json"),
                    "eligibility_gate": m.get("eligibility_gate"),
                    "language_gate": m.get("language_gate"),
                    "app_id": app_id,
                }
            )

    excluded_vetoed_count = 0
    eligible_rows: list[dict[str, Any]] = []
    for r in candidate_rows:
        if r.get("eligibility_gate") == "FAIL" or r.get("language_gate") == "FAIL":
            excluded_vetoed_count += 1
            continue
        eligible_rows.append(r)

    user_skills_lower = {str(s).lower() for s in (profile.get("skills") or [])}
    skill_counts: dict[str, dict[str, Any]] = {}
    for r in eligible_rows:
        missing_from_match = (
            json.loads(str(r["missing_skills_json"])) if isinstance(r.get("missing_skills_json"), str) else []
        )
        req_skills = (
            json.loads(str(r["required_skills_json"])) if isinstance(r.get("required_skills_json"), str) else []
        )
        gaps = missing_from_match if missing_from_match else [s for s in req_skills if str(s).lower() not in user_skills_lower]
        role_label = f"{r['company']}: {r['title']}"
        for skill in gaps:
            entry = skill_counts.setdefault(skill, {"count": 0, "roles": []})
            entry["count"] += 1
            if role_label not in entry["roles"]:
                entry["roles"].append(role_label)

    sorted_skills = sorted(skill_counts.items(), key=lambda kv: kv[1]["count"], reverse=True)[:15]
    missing_skills = [
        {
            "skill": skill,
            "demandCount": data["count"],
            "priority": "Critical" if (idx < 3 or data["count"] >= 3) else ("High" if idx < 7 else "Medium"),
            "relatedRoles": data["roles"][:4],
        }
        for idx, (skill, data) in enumerate(sorted_skills)
    ]

    ai_provider = "deterministic"
    top_gaps = ", ".join(f"{m['skill']} ({m['demandCount']} roles)" for m in missing_skills[:8])
    try:
        res, provider, model = await complete_json(
            user_id=user_id,
            access_token=access_token,
            task_type="skill_gap_roadmap",
            system_prompt="You create practical, project-based learning roadmaps for students targeting tech & AI internships.",
            user_prompt=(
                f"Student current skills: {', '.join(profile.get('skills') or []) or 'Beginner'}\n"
                f"Target Domains: {', '.join(profile.get('targetDomains') or [])}\n"
                f"Top Missing Skills from {len(eligible_rows)} eligible target internships: {top_gaps or 'Core software & system design skills'}\n\n"
                "Return JSON:\n"
                '{\n  "roadmap": [{ "phase": "Phase 1: ...", "duration": "2 weeks", "focusSkills": string[], "outcomes": string[], "resources": string[] }],\n'
                '  "recommendedProjects": [{ "title": string, "skillsCovered": string[], "description": string, "deliverable": string }]\n}'
            ),
            schema=_RoadmapAiSchema,
            max_tokens=1800,
            temperature=0.3,
        )
        roadmap = [p.model_dump() for p in res.roadmap]
        recommended_projects = [p.model_dump() for p in res.recommendedProjects]
        ai_provider = f"{provider} ({model})"
    except Exception:
        s1 = [m["skill"] for m in missing_skills[:3]]
        s2 = [m["skill"] for m in missing_skills[3:6]]
        roadmap = [
            {
                "phase": "Phase 1: Core Missing Foundations",
                "duration": "Weeks 1-2",
                "focusSkills": s1 if s1 else ["TypeScript", "SQL", "Git"],
                "outcomes": ["Complete official documentation tutorials", "Build 2 small CLI/API exercises"],
                "resources": ["Official Documentation", "Full Stack Open / FastAPI Docs"],
            },
            {
                "phase": "Phase 2: Production Integration & Portfolio",
                "duration": "Weeks 3-5",
                "focusSkills": s2 if s2 else ["Docker", "CI/CD", "Testing"],
                "outcomes": ["Deploy a containerized project with automated tests", "Publish clean README & architecture diagram"],
                "resources": ["Docker Official Guide", "GitHub Actions Quickstart"],
            },
        ]
        recommended_projects = [
            {
                "title": "End-to-End Domain Capstone Project",
                "skillsCovered": (s1 if s1 else ["Python", "Docker", "PostgreSQL"])[:4],
                "description": "Build and deploy a measurable tool addressing a real workflow problem using your highest-demand missing skills.",
                "deliverable": "Public GitHub repository with live demo, benchmarks, and unit tests.",
            },
            {
                "title": "Open-Source Documentation & Bugfix Contribution",
                "skillsCovered": ["Git", "Testing", *s2[:2]],
                "description": "Contribute 2 merged PRs to an active open-source project in your target internship domain.",
                "deliverable": "2 merged pull requests linked on your resume.",
            },
        ]

    snap_id = str(uuid.uuid4())
    created_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    await db.table("kraven_skill_gap_snapshots").insert(
        {
            "id": snap_id,
            "user_id": user_id,
            "opportunity_type": opportunity_type,
            "analyzed_count": len(eligible_rows),
            "excluded_vetoed_count": excluded_vetoed_count,
            "missing_skills_json": json.dumps(missing_skills),
            "roadmap_json": json.dumps(roadmap),
            "recommended_projects_json": json.dumps(recommended_projects),
            "ai_provider": ai_provider,
            "created_at": created_at,
        }
    ).execute()

    return {
        "id": snap_id,
        "opportunityType": opportunity_type,
        "analyzedCount": len(eligible_rows),
        "excludedVetoedCount": excluded_vetoed_count,
        "missingSkills": missing_skills,
        "roadmap": roadmap,
        "recommendedProjects": recommended_projects,
        "aiProvider": ai_provider,
        "createdAt": created_at,
    }


async def get_latest_roadmap(
    user_id: str,
    opportunity_type: str | None = None,
    access_token: str | None = None,
) -> dict[str, Any] | None:
    db = get_db_client(access_token)
    q = db.table("kraven_skill_gap_snapshots").select("*").eq("user_id", user_id)
    if opportunity_type:
        q = q.eq("opportunity_type", opportunity_type)
    rows = await q.order("created_at", ascending=False).limit(5).execute() or []
    if not rows:
        return None
    r = rows[0]
    return {
        "id": str(r["id"]),
        "opportunityType": "job" if r.get("opportunity_type") == "job" else "internship",
        "analyzedCount": int(r["analyzed_count"]),
        "excludedVetoedCount": int(r["excluded_vetoed_count"]),
        "missingSkills": json.loads(str(r["missing_skills_json"])),
        "roadmap": json.loads(str(r["roadmap_json"])),
        "recommendedProjects": json.loads(str(r["recommended_projects_json"])),
        "aiProvider": str(r["ai_provider"]),
        "createdAt": str(r["created_at"]),
    }
