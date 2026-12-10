import io

import pytest
from openpyxl import load_workbook

from app.db.client import get_db_client
from app.discovery.classifier import (
    classify_domains,
    classify_raw_internship,
    classify_region,
    extract_stipend,
    is_internship_candidate,
    is_job_candidate,
    matches_city_filter,
)
from app.discovery.service import ingest_raw_internships, map_internship_row, run_expiry_sweep
from app.matching.evaluator import compute_deterministic_match
from app.profile.profile_service import get_or_create_profile, save_profile
from app.tracker.excel_export import export_applications_excel
from app.tracker.tracker_service import list_applications, upsert_application

USER_ID = "test-student-1"


@pytest.mark.asyncio
async def test_classify_internship_fields():
    await get_or_create_profile(USER_ID)
    assert is_internship_candidate("Generative AI Intern", "Build RAG pipelines") is True
    assert is_internship_candidate("Senior Principal Architect", "10+ years required") is False

    classified = classify_raw_internship(
        {
            "title": "Generative AI Engineering Intern",
            "company": "NeuralCrop Labs",
            "sourceName": "Firecrawl",
            "sourceType": "firecrawl",
            "sourceUrl": "https://neuralcrop.example/careers/genai-intern",
            "location": "Bengaluru, India (Hybrid)",
            "rawDescription": """
                Join our team for a 6 months hybrid internship in Bengaluru, India.
                Stipend: ₹45,000/month. Application deadline: 2027-03-15.
                Required skills: Python, PyTorch, LangChain, RAG, FastAPI, Docker.
                Currently enrolled B.Tech / M.Tech students graduating in 2027.
                Questions? Reach out to careers@neuralcrop.example.
            """,
        }
    )

    assert "Generative AI" in classified["domainTags"]
    assert "AI/ML Engineering" in classified["domainTags"]
    assert classified["region"] == "India"
    assert classified["workMode"] == "hybrid"
    assert classified["isPaid"] == "paid"
    assert classified["stipendCurrency"] == "INR"
    assert classified["stipendMin"] == 45000
    assert "6 months" in classified["duration"].lower()
    assert classified["deadline"] == "2027-03-15"
    assert classified["contactEmail"] == "careers@neuralcrop.example"
    for skill in ("Python", "PyTorch", "LangChain", "RAG", "FastAPI", "Docker"):
        assert skill in classified["requiredSkills"]


@pytest.mark.asyncio
async def test_deduplication_and_expiry_sweep():
    await get_or_create_profile(USER_ID)
    batch = [
        {
            "title": "Backend Engineering Intern",
            "company": "CloudScale",
            "sourceName": "Greenhouse",
            "sourceType": "greenhouse",
            "sourceUrl": "https://boards.greenhouse.io/cloudscale/jobs/999111",
            "location": "Remote",
            "rawDescription": "12 weeks paid remote backend internship using Go, PostgreSQL, Redis, Docker.",
        },
        {
            "title": "Expired Research Intern",
            "company": "PastLab",
            "sourceName": "Firecrawl",
            "sourceType": "firecrawl",
            "sourceUrl": "https://pastlab.example/intern",
            "location": "USA",
            "rawDescription": "Application deadline: 2022-01-10. Summer research internship in NLP.",
        },
    ]

    first = await ingest_raw_internships(USER_ID, batch)
    assert first["newAdded"] == 2
    assert first["duplicatesSkipped"] == 0
    assert first["expiredFlagged"] == 1

    second = await ingest_raw_internships(USER_ID, batch)
    assert second["newAdded"] == 0
    assert second["duplicatesSkipped"] == 2

    sweep = await run_expiry_sweep(USER_ID, False)
    assert sweep["checked"] >= 1


@pytest.mark.asyncio
async def test_eligibility_gates_and_scoring():
    profile = await save_profile(
        USER_ID,
        {
            "academicYear": "3rd Year B.Tech",
            "graduationDate": "2027-05",
            "skills": ["Python", "PyTorch", "RAG", "FastAPI"],
            "targetDomains": ["Generative AI", "AI/ML Engineering"],
            "targetRegions": ["India", "USA"],
            "workAuthorization": {"India": "Citizen", "USA": "Requires sponsorship"},
            "projects": [{"name": "RAG Copilot", "description": "Built RAG", "techStack": ["LangChain"]}],
        },
    )

    await ingest_raw_internships(
        USER_ID,
        [
            {
                "title": "GenAI Intern",
                "company": "BharatAI",
                "sourceName": "Firecrawl",
                "sourceType": "firecrawl",
                "sourceUrl": "https://bharatai.example/intern",
                "location": "Bengaluru, India",
                "rawDescription": "Python, PyTorch, RAG, LangChain, Docker required. Remote or hybrid in India.",
            },
            {
                "title": "Defense Systems Intern",
                "company": "GovAero",
                "sourceName": "Greenhouse",
                "sourceType": "greenhouse",
                "sourceUrl": "https://govaero.example/intern",
                "location": "Washington, DC, USA",
                "rawDescription": "Must be a US Citizen with active security clearance. C++ required.",
            },
        ],
    )

    db = get_db_client()
    raw_rows = await db.table("kraven_internships").select("*").eq("user_id", USER_ID).execute()
    rows = [map_internship_row(r) for r in raw_rows]

    india_role = next(r for r in rows if r["company"] == "BharatAI")
    us_defense = next(r for r in rows if r["company"] == "GovAero")

    m1 = compute_deterministic_match(profile, india_role)
    assert m1["eligibilityGate"] == "PASS"
    assert m1["overallScore"] >= 70
    for s in ("Python", "PyTorch", "RAG", "LangChain"):
        assert s in m1["matchingSkills"]
    assert "Docker" in m1["missingSkills"]

    m2 = compute_deterministic_match(profile, us_defense)
    assert m2["eligibilityGate"] == "FAIL"


def test_region_and_non_tech_domain_filtering():
    assert classify_region("In-Office", "", "Software Engineer Intern (2027) - Austin, TX") == "USA"
    assert classify_region("In-Office", "", "Product Manager Intern (2027) - Lisbon, PT") == "Europe"
    assert classify_region("In-Office", "", "Software Engineer Intern (2027) - London, UK") == "Europe"
    assert classify_region("Belgrade, Serbia", "", "Product Management Intern") == "Europe"

    hr_domains = classify_domains(
        "People Team Intern, EMEA Employment Compliance",
        "Join our HR team at an AI-powered cloud company.",
    )
    assert hr_domains == ["Other Tech"]


@pytest.mark.asyncio
async def test_jobs_vs_internships_separation_and_excel():
    assert is_job_candidate("Senior AI Engineer", "Full-time LLM systems role") is True
    assert is_internship_candidate("Senior AI Engineer", "Full-time LLM systems role") is False
    assert is_job_candidate("Software Engineering Intern", "12-week summer internship") is False
    assert is_internship_candidate("Software Engineering Intern", "12-week summer internship") is True

    intern_ingest = await ingest_raw_internships(
        USER_ID,
        [
            {
                "title": "AI Engineering Intern",
                "company": "InternCorp",
                "sourceName": "Ashby",
                "sourceType": "ashby",
                "sourceUrl": "https://jobs.ashbyhq.com/interncorp/1",
                "location": "Remote",
                "rawDescription": "12-week paid internship in PyTorch and Python.",
            }
        ],
        "internship",
    )
    job_ingest = await ingest_raw_internships(
        USER_ID,
        [
            {
                "title": "Senior AI Engineer",
                "company": "JobCorp",
                "sourceName": "Greenhouse",
                "sourceType": "greenhouse",
                "sourceUrl": "https://boards.greenhouse.io/jobcorp/jobs/101",
                "applyUrl": "https://boards.greenhouse.io/jobcorp/jobs/101#app",
                "location": "Bengaluru, India",
                "rawDescription": "Full-time AI systems engineer role with Python, FastAPI, Docker.",
            }
        ],
        "job",
    )

    db = get_db_client()
    raw_rows = await db.table("kraven_internships").select("*").eq("user_id", USER_ID).execute()
    rows = [map_internship_row(r) for r in raw_rows]

    intern_item = next(r for r in rows if r["id"] == intern_ingest["newIds"][0])
    job_item = next(r for r in rows if r["id"] == job_ingest["newIds"][0])
    assert intern_item["opportunityType"] == "internship"
    assert job_item["opportunityType"] == "job"
    assert job_item["duration"] == "Full-Time"
    assert job_item["experienceLevel"] == "Senior / Staff"

    await upsert_application(user_id=USER_ID, internship_id=intern_item["id"], status="saved")
    await upsert_application(user_id=USER_ID, internship_id=job_item["id"], status="applied")

    intern_apps = await list_applications(USER_ID, "internship")
    job_apps = await list_applications(USER_ID, "job")
    assert len(intern_apps) == 1
    assert intern_apps[0]["title"] == "AI Engineering Intern"
    assert len(job_apps) == 1
    assert job_apps[0]["title"] == "Senior AI Engineer"

    xlsx_bytes = await export_applications_excel(USER_ID, "job")
    wb = load_workbook(io.BytesIO(xlsx_bytes))
    sheet = wb["Tracked Jobs"]
    assert sheet.max_row == 2
    assert sheet.cell(row=2, column=1).value == "Senior AI Engineer"


def test_stipend_malformed_currency_punctuation():
    # Previously `[\d,]+` matched `,` -> float("") raised ValueError.
    res_inr = extract_stipend("Compensation paid in INR, based on experience.")
    assert res_inr["stipendMin"] is None
    res_usd = extract_stipend("Pay: $, negotiable for qualified interns.")
    assert res_usd["stipendMin"] is None
    res_eur = extract_stipend("Allowance: EUR , competitive")
    assert res_eur["stipendMin"] is None
    res_valid = extract_stipend("Stipend: $45 - $55 / hr")
    assert res_valid["stipendMin"] == 45.0
    assert res_valid["stipendMax"] == 55.0
    assert res_valid["stipendCurrency"] == "USD"


def test_data_science_and_analyst_domain_classification():
    for title in (
        "Data Scientist",
        "Data Analyst",
        "Director, Data Science",
        "Analytics Engineer",
        "Applied Data Researcher",
    ):
        domains = classify_domains(title, f"Join our team as a {title}.")
        assert "Data Science" in domains, f"Expected Data Science for {title}, got {domains}"

    assert classify_domains("Accounting Analyst", "Financial ledger reconciliation and AP/AR.") == ["Other Tech"]


def test_city_alias_matching():
    assert matches_city_filter("Bengaluru, India", "Data Scientist", "Bangalore") is True
    assert matches_city_filter("Bangalore, Karnataka", "Backend Engineer", "Bengaluru") is True
    assert matches_city_filter("Hybrid - NYC", "AI Engineer", "New York") is True
    assert matches_city_filter("San Francisco Bay Area", "ML Intern", "San Francisco") is True
    # Short aliases like 'sf' must respect word boundaries so 'Transfer' does not match.
    assert matches_city_filter("Global Transfer Team", "Operations Intern", "SF") is False
    assert matches_city_filter("Jaipur, Rajasthan", "Software Intern", "Jaipur") is True


def test_parse_wwr_rss_feed_internships_and_jobs():
    from app.discovery.open_boards import parse_rss_job_feed

    sample_xml = """<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0">
      <channel>
        <item>
          <title>AcmeAI: Machine Learning Intern</title>
          <link>https://weworkremotely.com/remote-jobs/acmeai-ml-intern</link>
          <region>Anywhere in the World</region>
          <category>Back-End Programming</category>
          <description>Paid 12-week summer internship working with Python and PyTorch.</description>
        </item>
        <item>
          <title>OrbitLabs: Senior Backend Engineer</title>
          <link>https://weworkremotely.com/remote-jobs/orbitlabs-senior-backend</link>
          <region>USA Only</region>
          <category>Back-End Programming</category>
          <description>Full-time engineering role building distributed APIs in Go and PostgreSQL.</description>
        </item>
        <item>
          <title>BookCorp: Payroll Coordinator</title>
          <link>https://weworkremotely.com/remote-jobs/bookcorp-payroll</link>
          <region>USA Only</region>
          <category>Finance</category>
          <description>Full-time accounting role managing monthly payroll.</description>
        </item>
      </channel>
    </rss>"""

    internships = parse_rss_job_feed(
        sample_xml,
        source_name="We Work Remotely",
        source_type="wwr",
        default_url="https://weworkremotely.com/categories/remote-programming-jobs.rss",
        opportunity_type="internship",
    )
    assert len(internships) == 1
    assert internships[0]["company"] == "AcmeAI"
    assert internships[0]["title"] == "Machine Learning Intern"
    assert internships[0]["explicitWorkMode"] == "remote"

    jobs = parse_rss_job_feed(
        sample_xml,
        source_name="We Work Remotely",
        source_type="wwr",
        default_url="https://weworkremotely.com/categories/remote-programming-jobs.rss",
        opportunity_type="job",
    )
    assert len(jobs) == 1
    assert jobs[0]["company"] == "OrbitLabs"
    assert jobs[0]["title"] == "Senior Backend Engineer"

