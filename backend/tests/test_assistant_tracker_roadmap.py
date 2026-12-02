import io

import pytest
from openpyxl import load_workbook

from app.assistant.assistant_service import analyze_ats_compatibility
from app.db.client import get_db_client
from app.discovery.service import ingest_raw_internships, map_internship_row
from app.matching.evaluator import evaluate_and_save_match
from app.profile.profile_service import get_or_create_profile, save_profile
from app.roadmap.roadmap_service import generate_skill_gap_roadmap
from app.tracker.excel_export import export_applications_excel, export_selected_internships_excel
from app.tracker.tracker_service import (
    bulk_upsert_applications,
    export_applications_csv,
    list_applications,
    update_application,
    upsert_application,
)

USER_ID = "student-ats-1"


@pytest.mark.asyncio
async def test_ats_tracker_and_roadmap():
    await get_or_create_profile(USER_ID)
    profile = await save_profile(
        USER_ID,
        {
            "degree": "B.Tech",
            "institution": "IIT Delhi",
            "skills": ["Python", "FastAPI", "React", "TypeScript"],
            "githubUrl": "https://github.com/aarav",
            "projects": [
                {
                    "name": "DocChat",
                    "description": "Reduced latency by 35% for 200 users",
                    "techStack": ["Python", "FastAPI"],
                }
            ],
            "resumeRawText": "B.Tech IIT Delhi. Built DocChat reducing latency by 35% with Python and FastAPI. Hardworking team player.",
        },
    )

    ingest = await ingest_raw_internships(
        USER_ID,
        [
            {
                "title": "Full-Stack AI Intern",
                "company": "Lumina",
                "sourceName": "Ashby",
                "sourceType": "ashby",
                "sourceUrl": "https://jobs.ashbyhq.com/lumina/1",
                "location": "Remote",
                "rawDescription": "Build LLM apps with Python, FastAPI, React, TypeScript, Docker, and PostgreSQL.",
            },
            {
                "title": "Clearance Intern",
                "company": "GovSec",
                "sourceName": "Greenhouse",
                "sourceType": "greenhouse",
                "sourceUrl": "https://boards.greenhouse.io/govsec/1",
                "location": "USA",
                "rawDescription": "Must be a US Citizen with security clearance. Python, FastAPI, React, TypeScript.",
            },
        ],
    )

    db = get_db_client()
    raw_rows = await db.table("kraven_internships").select("*").eq("user_id", USER_ID).execute()
    rows = [map_internship_row(r) for r in raw_rows]
    lumina = next(r for r in rows if r["id"] == ingest["newIds"][0])
    govsec = next(r for r in rows if r["id"] == ingest["newIds"][1])

    ats = await analyze_ats_compatibility(user_id=USER_ID, profile=profile, internship=lumina)
    for kw in ("Python", "FastAPI", "React", "TypeScript"):
        assert kw in ats["matchedKeywords"]
    assert "Docker" in ats["missingKeywords"]
    assert "PostgreSQL" in ats["missingKeywords"]
    assert "hardworking" in ats["echoTraps"]
    assert "team player" in ats["echoTraps"]
    assert ats["atsScore"] > 40

    app = await upsert_application(
        user_id=USER_ID,
        internship_id=lumina["id"],
        status="saved",
        notes="=SUM(A1:A2)",
    )
    await update_application(user_id=USER_ID, application_id=app["id"], status="applied")

    listed = await list_applications(USER_ID)
    assert listed[0]["status"] == "applied"
    assert len(listed[0]["events"]) >= 2

    csv = await export_applications_csv(USER_ID)
    assert "\"'=SUM(A1:A2)\"" in csv

    await evaluate_and_save_match(USER_ID, lumina, False)
    await evaluate_and_save_match(USER_ID, govsec, False)
    roadmap = await generate_skill_gap_roadmap(USER_ID)
    assert roadmap["analyzedCount"] == 1
    assert roadmap["excludedVetoedCount"] == 1
    missing_names = [m["skill"] for m in roadmap["missingSkills"]]
    assert "Docker" in missing_names
    assert "PostgreSQL" in missing_names


@pytest.mark.asyncio
async def test_bulk_save_and_excel_hyperlinks():
    await get_or_create_profile(USER_ID)
    ingest = await ingest_raw_internships(
        USER_ID,
        [
            {
                "title": "GenAI Engineering Intern",
                "company": "Lumina",
                "sourceName": "Ashby",
                "sourceType": "ashby",
                "sourceUrl": "https://jobs.ashbyhq.com/lumina/1",
                "applyUrl": "https://jobs.ashbyhq.com/lumina/1/application",
                "location": "Remote",
                "rawDescription": "Build RAG agents using Python and FastAPI.",
            },
            {
                "title": "Backend Intern",
                "company": "Vertex",
                "sourceName": "Greenhouse",
                "sourceType": "greenhouse",
                "sourceUrl": "https://boards.greenhouse.io/vertex/jobs/42",
                "location": "Bengaluru, India",
                "rawDescription": "API backend internship with TypeScript and PostgreSQL.",
            },
        ],
    )
    first_id, second_id = ingest["newIds"]

    await upsert_application(user_id=USER_ID, internship_id=first_id, status="applied", notes="=SUM(A1:A2)")

    bulk = await bulk_upsert_applications(
        user_id=USER_ID,
        internship_ids=[first_id, second_id, "non-existent-id"],
        status="saved",
    )
    assert bulk["createdCount"] == 1
    assert bulk["skippedExistingCount"] == 1
    assert bulk["notFoundCount"] == 1

    apps = await list_applications(USER_ID)
    assert len(apps) == 2
    first_app = next(a for a in apps if a["internshipId"] == first_id)
    second_app = next(a for a in apps if a["internshipId"] == second_id)
    assert first_app["status"] == "applied"
    assert second_app["status"] == "saved"
    assert "Bulk saved from Discovery Hub" in second_app["events"][0]["details"]

    xlsx_bytes = await export_applications_excel(USER_ID)
    wb = load_workbook(io.BytesIO(xlsx_bytes))
    sheet = wb["Tracked Applications"]
    headers = [sheet.cell(row=1, column=c).value for c in range(1, sheet.max_column + 1)]
    apply_col = headers.index("Direct Apply Link") + 1
    notes_col = headers.index("Notes") + 1

    apply_links = [
        sheet.cell(row=r, column=apply_col).hyperlink.target
        for r in range(2, sheet.max_row + 1)
        if sheet.cell(row=r, column=apply_col).hyperlink
    ]
    notes_cells = [str(sheet.cell(row=r, column=notes_col).value or "") for r in range(2, sheet.max_row + 1)]

    assert "https://jobs.ashbyhq.com/lumina/1/application" in apply_links
    assert "https://boards.greenhouse.io/vertex/jobs/42" in apply_links
    assert "'=SUM(A1:A2)" in notes_cells

    selected_bytes = await export_selected_internships_excel(USER_ID, [second_id])
    wb_sel = load_workbook(io.BytesIO(selected_bytes))
    sel_sheet = wb_sel["Discovered Opportunities"]
    assert sel_sheet.max_row == 2
