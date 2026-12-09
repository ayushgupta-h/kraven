from __future__ import annotations

import os
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

os.environ.setdefault("DATABASE_PATH", ":memory:")
os.environ["IN_MEMORY_TEST_DB"] = "true"
os.environ["ALLOW_IN_MEMORY_TEST_DB"] = "true"
os.environ.setdefault("SESSION_SECRET", "unit-test-secret-key-for-kraven")

from app.ai.embeddings import (  # noqa: E402
    cosine_similarity,
    deterministic_embed_text,
    embed_and_store_internships,
    embed_texts,
    format_pgvector,
)
from app.ai.rag import index_profile_chunks, retrieve_profile_evidence  # noqa: E402
from app.ai.reranker import rerank_documents  # noqa: E402
from app.assistant.tailoring_agent import (  # noqa: E402
    run_grounded_tailoring_agent,
    verify_draft_grounding,
)
from app.auth.session import AuthUser, UserContext, get_current_user_context  # noqa: E402
from app.db.client import get_db_client, reset_db_for_tests  # noqa: E402
from app.main import app  # noqa: E402


def _override_user_ctx() -> UserContext:
    return UserContext(
        user=AuthUser(
            id="rag-user-1",
            email="rag@example.com",
            name="RAG Tester",
            createdAt="2026-01-01T00:00:00Z",
        ),
        db=get_db_client(),
        access_token="test-token",
    )


@pytest.fixture(autouse=True)
def _clean_db() -> None:
    reset_db_for_tests()


def test_semantic_embedding_concepts_and_pgvector_format() -> None:
    v_query = deterministic_embed_text("deep learning framework training")
    v_pytorch = deterministic_embed_text("PyTorch transformer neural network intern")
    v_unrelated = deterministic_embed_text("Accounting audit payroll specialist")

    assert len(v_query) == 768
    assert cosine_similarity(v_query, v_pytorch) > cosine_similarity(v_query, v_unrelated)
    formatted = format_pgvector(v_query[:4])
    assert formatted.startswith("[") and formatted.endswith("]")


@pytest.mark.asyncio
async def test_hybrid_rpc_and_cross_encoder_reranker() -> None:
    db = get_db_client()
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    docs = [
        {
            "id": "job-rag",
            "user_id": "u1",
            "opportunity_type": "internship",
            "canonical_key": "k1",
            "title": "Generative AI RAG Intern",
            "company": "Perplexity",
            "location": "Bengaluru, India",
            "required_skills_json": '["Python", "RAG", "pgvector", "FastAPI"]',
            "cleaned_description": "Build hybrid vector retrieval and semantic reranking pipelines.",
            "discovered_at": now,
        },
        {
            "id": "job-mobile",
            "user_id": "u1",
            "opportunity_type": "internship",
            "canonical_key": "k2",
            "title": "iOS Mobile Intern",
            "company": "Spotify",
            "location": "London, UK",
            "required_skills_json": '["Swift", "iOS"]',
            "cleaned_description": "Build native mobile audio playback controls.",
            "discovered_at": now,
        },
    ]
    for d in docs:
        await db.table("kraven_internships").insert(d).execute()

    res = await embed_and_store_internships("u1", docs)
    assert res["embeddedCount"] == 2

    q_vecs, _ = await embed_texts(["semantic vector retrieval systems"], task_type="RETRIEVAL_QUERY")
    rpc_hits = await db.rpc(
        "match_kraven_internships_hybrid",
        {
            "query_text": "semantic vector retrieval systems",
            "query_embedding": format_pgvector(q_vecs[0]),
            "filter_type": "internship",
            "match_count": 10,
            "rrf_k": 60,
        },
    )
    assert rpc_hits
    assert rpc_hits[0]["id"] == "job-rag"

    reranked, provider = await rerank_documents(
        "semantic vector retrieval",
        [
            {"id": "job-mobile", "title": "iOS Mobile Intern", "skills": ["Swift"], "text": "Swift mobile playback", "rrfScore": 0.01, "vectorSimilarity": 0.05},
            {"id": "job-rag", "title": "Generative AI RAG Intern", "skills": ["RAG", "pgvector"], "text": "hybrid vector retrieval semantic reranking RAG pgvector", "rrfScore": 0.03, "vectorSimilarity": 0.65},
        ],
    )
    assert provider
    assert reranked[0]["id"] == "job-rag"
    assert reranked[0]["rerankScore"] > reranked[1]["rerankScore"]


def test_hybrid_search_api_endpoint() -> None:
    app.dependency_overrides[get_current_user_context] = _override_user_ctx
    try:
        client = TestClient(app)
        now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        import asyncio

        db = get_db_client()
        asyncio.run(
            db.table("kraven_internships")
            .insert(
                [
                    {
                        "id": "api-dl-1",
                        "user_id": "rag-user-1",
                        "opportunity_type": "internship",
                        "canonical_key": "dl-1",
                        "title": "PyTorch Transformer Research Intern",
                        "company": "NeuralLabs",
                        "location": "Bengaluru, India",
                        "region": "India",
                        "required_skills_json": '["Python", "PyTorch", "Transformers"]',
                        "domain_tags_json": '["AI/ML Engineering"]',
                        "cleaned_description": "Train deep neural networks with PyTorch.",
                        "discovered_at": now,
                        "updated_at": now,
                    },
                    {
                        "id": "api-fin-2",
                        "user_id": "rag-user-1",
                        "opportunity_type": "internship",
                        "canonical_key": "fin-2",
                        "title": "Corporate Accounting Intern",
                        "company": "LedgerCorp",
                        "location": "London, UK",
                        "region": "Europe",
                        "required_skills_json": '["Excel"]',
                        "domain_tags_json": '["Other Tech"]',
                        "cleaned_description": "Prepare quarterly tax spreadsheets.",
                        "discovered_at": now,
                        "updated_at": now,
                    },
                ]
            )
            .execute()
        )

        resp = client.get(
            "/api/internships?type=internship&searchMode=hybrid&q=deep+learning+framework&sort=relevance",
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["searchMeta"]["mode"] == "hybrid"
        assert body["internships"]
        assert body["internships"][0]["id"] == "api-dl-1"
        assert body["internships"][0]["retrieval"]["rerankScore"] > 0

        tailor_res = client.post(
            "/api/assistant/agent-tailor",
            json={"internshipId": "api-dl-1", "docType": "cv", "maxRevisions": 1},
        )
        assert tailor_res.status_code == 200
        doc = tailor_res.json()["document"]
        assert doc["agentTrace"]["finalFaithfulness"] == 1.0
        assert len(doc["agentTrace"]["steps"]) >= 4
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_grounded_rag_and_self_critique_strips_trap_hallucinations() -> None:
    profile = {
        "userId": "u-tailor",
        "academicYear": "Final Year B.Tech",
        "graduationDate": "May 2026",
        "degree": "B.Tech",
        "institution": "IIIT",
        "major": "CSE",
        "skills": ["Python", "FastAPI", "React", "PostgreSQL"],
        "projects": [
            {
                "name": "Kraven",
                "description": "Built FastAPI and PostgreSQL pgvector search engine reducing latency by 35%.",
                "techStack": ["Python", "FastAPI", "PostgreSQL"],
            }
        ],
        "experience": [],
    }
    internship = {
        "id": "trap-role-1",
        "title": "Platform & AI Intern",
        "company": "TrapCorp",
        "requiredSkills": ["Python", "FastAPI", "Kubernetes", "Rust", "Kafka"],
        "domainTags": ["Backend Engineering"],
        "cleanedDescription": "Needs Python, FastAPI, Kubernetes, Rust, Kafka.",
    }

    chunks = await index_profile_chunks("u-tailor", profile)
    assert any(c["sourceId"] == "P1" for c in chunks)

    retrieved = await retrieve_profile_evidence("u-tailor", "FastAPI PostgreSQL search", profile=profile)
    assert retrieved

    trap_draft = (
        "# Candidate\n"
        "- Built backend in Python, FastAPI, Kubernetes, Rust, Kafka improving throughput by 99% [P1].\n"
    )
    v_bad = verify_draft_grounding(trap_draft, retrieved, profile)
    assert "Kubernetes" in v_bad["unsupportedSkills"]
    assert "Rust" in v_bad["unsupportedSkills"]
    assert "Kafka" in v_bad["unsupportedSkills"]
    assert "99%" in v_bad["unsupportedMetrics"]
    assert v_bad["faithfulnessScore"] < 0.5

    doc = await run_grounded_tailoring_agent(
        user_id="u-tailor",
        user_name="Ayush Gupta",
        user_email="ayush@example.com",
        profile=profile,
        internship=internship,
        doc_type="cv",
        max_revisions=1,
        use_llm=False,
        simulated_ungrounded_draft=trap_draft,
    )
    trace = doc["agentTrace"]
    assert trace["revisionsRun"] == 1
    assert trace["finalFaithfulness"] == 1.0
    assert trace["unsupportedClaimsRemaining"] == []
    assert "Kubernetes" not in doc["contentMd"]
    assert "Rust" not in doc["contentMd"]
    assert "Kafka" not in doc["contentMd"]
    assert "99%" not in doc["contentMd"]
    assert "[P1]" in doc["contentMd"]
