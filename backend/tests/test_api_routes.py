from fastapi.testclient import TestClient

from app.auth.session import AuthUser, UserContext, get_current_user_context
from app.db.client import get_db_client
from app.discovery.service import ingest_raw_internships
from app.main import app


def _override_user_ctx():
    user = AuthUser(
        id="api-user-1",
        email="aarav@example.com",
        name="Aarav",
        createdAt="2026-01-01T00:00:00Z",
    )
    return UserContext(user=user, db=get_db_client(), access_token="test-token")


def test_health_and_unauth():
    client = TestClient(app)
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["ok"] is True

    me_res = client.get("/api/auth/me")
    assert me_res.status_code == 401
    dash_res = client.get("/api/dashboard")
    assert dash_res.status_code == 401


def test_authenticated_endpoints_flow():
    app.dependency_overrides[get_current_user_context] = _override_user_ctx
    try:
        client = TestClient(app)

        prof_res = client.get("/api/profile")
        assert prof_res.status_code == 200
        assert prof_res.json()["profile"]["userId"] == "api-user-1"

        put_res = client.put("/api/profile", json={"skills": ["Python", "FastAPI", "React"]})
        assert put_res.status_code == 200
        assert put_res.json()["profile"]["skills"] == ["Python", "FastAPI", "React"]

        settings_res = client.get("/api/settings")
        assert settings_res.status_code == 200
        assert settings_res.json()["settings"]["order"] == ["groq", "openrouter", "gemini"]

        dash_res = client.get("/api/dashboard")
        assert dash_res.status_code == 200
        assert "counts" in dash_res.json()

        list_res = client.get("/api/internships")
        assert list_res.status_code == 200
        assert list_res.json()["total"] == 0

        # Test seeded internship + match + application + roadmap via HTTP
        import asyncio

        ingest = asyncio.run(
            ingest_raw_internships(
                "api-user-1",
                [
                    {
                        "title": "Python AI Intern",
                        "company": "KravenAI",
                        "sourceName": "Ashby",
                        "sourceType": "ashby",
                        "sourceUrl": "https://jobs.ashbyhq.com/kravenai/1",
                        "location": "Remote",
                        "rawDescription": "Build Python + FastAPI + Docker agents.",
                    }
                ],
            )
        )
        intern_id = ingest["newIds"][0]

        match_res = client.post("/api/match/evaluate", json={"internshipId": intern_id, "useAi": False})
        assert match_res.status_code == 200
        assert match_res.json()["match"]["overallScore"] > 50

        app_res = client.post("/api/applications", json={"internshipId": intern_id, "status": "saved"})
        assert app_res.status_code == 201
        app_id = app_res.json()["application"]["id"]

        patch_res = client.patch(f"/api/applications/{app_id}", json={"status": "applied", "notes": "Sent CV"})
        assert patch_res.status_code == 200
        assert patch_res.json()["application"]["status"] == "applied"

        csv_res = client.get("/api/applications/export")
        assert csv_res.status_code == 200
        assert "KravenAI" in csv_res.text

        xlsx_res = client.post("/api/internships/export-xlsx", json={"internshipIds": [intern_id]})
        assert xlsx_res.status_code == 200
        assert "spreadsheetml" in xlsx_res.headers["content-type"]

        iv_res = client.post("/api/interview/session", json={"internshipId": intern_id, "difficulty": "Technical"})
        assert iv_res.status_code == 201
        sess_id = iv_res.json()["session"]["id"]

        turn_res = client.post(
            "/api/interview/respond",
            json={"sessionId": sess_id, "answer": "I used FastAPI and Python with async httpx workers.", "finish": True},
        )
        assert turn_res.status_code == 200
        assert turn_res.json()["session"]["status"] == "completed"

        rm_res = client.post("/api/roadmap/analyze", json={"opportunityType": "internship"})
        assert rm_res.status_code == 200
        assert rm_res.json()["snapshot"]["analyzedCount"] == 1

        # Seed Bangalore (spelled Bengaluru) and London items and verify city filter + availableCities
        asyncio.run(
            ingest_raw_internships(
                "api-user-1",
                [
                    {
                        "title": "Data Science Engineer",
                        "company": "BengaluruTech",
                        "sourceName": "Greenhouse",
                        "sourceType": "greenhouse",
                        "sourceUrl": "https://boards.greenhouse.io/btech/1",
                        "location": "Bengaluru, India",
                        "rawDescription": "Build Python ML pipelines in Bengaluru.",
                    },
                    {
                        "title": "Applied AI Engineer",
                        "company": "LondonLabs",
                        "sourceName": "Greenhouse",
                        "sourceType": "greenhouse",
                        "sourceUrl": "https://boards.greenhouse.io/llabs/2",
                        "location": "London, United Kingdom",
                        "rawDescription": "Work on distributed AI systems in London.",
                    },
                ],
                "job",
            )
        )
        blr_res = client.get("/api/internships?type=job&city=Bangalore")
        assert blr_res.status_code == 200
        blr_data = blr_res.json()
        assert blr_data["total"] == 1
        assert blr_data["internships"][0]["company"] == "BengaluruTech"
        assert "Bangalore" in blr_data["availableCities"]
        assert "London" in blr_data["availableCities"]

        disc_res = client.post(
            "/api/discover",
            json={
                "opportunityType": "job",
                "query": "Data Scientist",
                "regions": ["India", "Europe"],
                "cities": ["Bangalore", "London"],
                "sources": ["greenhouse", "himalayas", "jobicy", "remoteok", "wwr"],
            },
        )
        assert disc_res.status_code == 202
        assert "job" in disc_res.json()
    finally:
        app.dependency_overrides.clear()
