from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from evals.metrics import (
    evaluate_faithfulness_with_judge,
    mean_reciprocal_rank,
    ndcg_at_k,
    precision_recall_f1,
    recall_at_k,
)


def _load_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


async def eval_retrieval(*, mode: str) -> dict[str, Any]:
    from app.ai.embeddings import build_internship_embedding_text, embed_texts, format_pgvector
    from app.ai.reranker import rerank_documents
    from app.db.client import get_db_client, reset_db_for_tests

    dataset_path = _BACKEND_DIR / "evals" / "dataset" / "retrieval_benchmark.json"
    data = _load_json(dataset_path)
    corpus: list[dict[str, Any]] = data["corpus"]
    queries: list[dict[str, Any]] = data["queries"]

    reset_db_for_tests()
    db = get_db_client()
    user_id = "eval-retrieval-user"
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

    texts = [build_internship_embedding_text(item) for item in corpus]
    vectors, embed_provider = await embed_texts(
        texts,
        task_type="RETRIEVAL_DOCUMENT",
        force_deterministic=(mode == "offline"),
    )

    doc_by_id: dict[str, dict[str, Any]] = {}
    for item, vec in zip(corpus, vectors):
        doc_by_id[item["id"]] = item
        await db.table("kraven_internships").insert(
            {
                "id": item["id"],
                "user_id": user_id,
                "opportunity_type": "internship",
                "canonical_key": f"eval-{item['id']}",
                "title": item["title"],
                "company": item["company"],
                "source_name": "EvalDataset",
                "source_type": "eval",
                "source_url": f"https://example.com/{item['id']}",
                "apply_url": f"https://example.com/{item['id']}",
                "domain_tags_json": json.dumps(item["domainTags"]),
                "work_mode": item["workMode"],
                "region": item["region"],
                "location": item["location"],
                "required_skills_json": json.dumps(item["requiredSkills"]),
                "cleaned_description": item["cleanedDescription"],
                "embedding": format_pgvector(vec),
                "discovered_at": now,
                "updated_at": now,
            }
        ).execute()

    systems: dict[str, dict[str, list[float]]] = {
        "keyword_baseline": {"ndcg5": [], "ndcg10": [], "mrr": [], "recall10": [], "latencies": []},
        "hybrid_pgvector_rrf": {"ndcg5": [], "ndcg10": [], "mrr": [], "recall10": [], "latencies": []},
        "hybrid_cross_rerank": {"ndcg5": [], "ndcg10": [], "mrr": [], "recall10": [], "latencies": []},
    }
    reranker_used = "cross-feature-reranker"

    for q_obj in queries:
        q_text = str(q_obj["query"])
        rel_map: dict[str, int] = {k: int(v) for k, v in q_obj["relevance"].items()}
        ideal_rels = sorted(rel_map.values(), reverse=True)
        relevant_ids = [k for k, v in rel_map.items() if v >= 1]

        # System A: Naive keyword substring baseline (terms >= 3 chars)
        t0 = time.monotonic()
        q_terms = [t.strip(".,").lower() for t in q_text.split() if len(t.strip(".,")) >= 3]
        kw_scored: list[tuple[str, float]] = []
        for doc in corpus:
            hay = f"{doc['title']} {doc['company']} {doc['location']} {' '.join(doc['requiredSkills'])} {doc['cleanedDescription']}".lower()
            hits = sum(1 for term in q_terms if term in hay)
            kw_scored.append((doc["id"], float(hits)))
        kw_scored.sort(key=lambda x: x[1], reverse=True)
        kw_ids = [doc_id for doc_id, _ in kw_scored]
        kw_rels = [float(rel_map.get(i, 0)) for i in kw_ids]
        systems["keyword_baseline"]["ndcg5"].append(ndcg_at_k(kw_rels, 5, ideal_rels))
        systems["keyword_baseline"]["ndcg10"].append(ndcg_at_k(kw_rels, 10, ideal_rels))
        systems["keyword_baseline"]["mrr"].append(mean_reciprocal_rank(kw_rels))
        systems["keyword_baseline"]["recall10"].append(recall_at_k(kw_ids, relevant_ids, 10))
        systems["keyword_baseline"]["latencies"].append((time.monotonic() - t0) * 1000.0)

        # System B: Hybrid Search (FTS + Vector RRF)
        t1 = time.monotonic()
        q_vecs, _ = await embed_texts(
            [q_text],
            task_type="RETRIEVAL_QUERY",
            force_deterministic=(mode == "offline"),
        )
        rpc_rows = await db.rpc(
            "match_kraven_internships_hybrid",
            {
                "query_text": q_text,
                "query_embedding": format_pgvector(q_vecs[0]),
                "filter_type": "internship",
                "match_count": 30,
                "rrf_k": 60,
            },
        )
        hyb_ids = [str(r["id"]) for r in rpc_rows]
        hyb_rels = [float(rel_map.get(i, 0)) for i in hyb_ids]
        hyb_ms = (time.monotonic() - t1) * 1000.0
        systems["hybrid_pgvector_rrf"]["ndcg5"].append(ndcg_at_k(hyb_rels, 5, ideal_rels))
        systems["hybrid_pgvector_rrf"]["ndcg10"].append(ndcg_at_k(hyb_rels, 10, ideal_rels))
        systems["hybrid_pgvector_rrf"]["mrr"].append(mean_reciprocal_rank(hyb_rels))
        systems["hybrid_pgvector_rrf"]["recall10"].append(recall_at_k(hyb_ids, relevant_ids, 10))
        systems["hybrid_pgvector_rrf"]["latencies"].append(hyb_ms)

        # System C: Hybrid RRF + Cross-Encoder Reranking (Top-25)
        t2 = time.monotonic()
        candidates = []
        for row in rpc_rows[:25]:
            doc = doc_by_id[str(row["id"])]
            candidates.append(
                {
                    "id": doc["id"],
                    "title": doc["title"],
                    "skills": doc["requiredSkills"],
                    "text": build_internship_embedding_text(doc),
                    "rrfScore": row["rrf_score"],
                    "vectorSimilarity": row["vector_similarity"],
                }
            )
        reranked, reranker_used = await rerank_documents(
            q_text,
            candidates,
            top_k=25,
            allow_llm_fallback=(mode == "live"),
        )
        rr_ids = [str(r["id"]) for r in reranked]
        rr_rels = [float(rel_map.get(i, 0)) for i in rr_ids]
        rr_ms = hyb_ms + (time.monotonic() - t2) * 1000.0
        systems["hybrid_cross_rerank"]["ndcg5"].append(ndcg_at_k(rr_rels, 5, ideal_rels))
        systems["hybrid_cross_rerank"]["ndcg10"].append(ndcg_at_k(rr_rels, 10, ideal_rels))
        systems["hybrid_cross_rerank"]["mrr"].append(mean_reciprocal_rank(rr_rels))
        systems["hybrid_cross_rerank"]["recall10"].append(recall_at_k(rr_ids, relevant_ids, 10))
        systems["hybrid_cross_rerank"]["latencies"].append(rr_ms)

    def _avg(vals: list[float]) -> float:
        return round(sum(vals) / max(1, len(vals)), 4)

    summary = {}
    for name, metrics_dict in systems.items():
        summary[name] = {
            "ndcg5": _avg(metrics_dict["ndcg5"]),
            "ndcg10": _avg(metrics_dict["ndcg10"]),
            "mrr": _avg(metrics_dict["mrr"]),
            "recall10": _avg(metrics_dict["recall10"]),
            "avgLatencyMs": round(_avg(metrics_dict["latencies"]), 2),
        }

    return {
        "numQueries": len(queries),
        "corpusSize": len(corpus),
        "embedProvider": embed_provider,
        "rerankerProvider": reranker_used,
        "systems": summary,
    }


def eval_extraction() -> dict[str, Any]:
    from app.discovery.classifier import classify_raw_internship
    from app.matching.evaluator import compute_deterministic_match

    cases = _load_json(_BACKEND_DIR / "evals" / "dataset" / "extraction_benchmark.json")
    skill_f1s: list[float] = []
    skill_precs: list[float] = []
    skill_recs: list[float] = []
    domain_f1s: list[float] = []
    gate_correct = 0

    for idx, case in enumerate(cases):
        raw = {
            "title": case["raw"]["title"],
            "company": case["raw"]["company"],
            "location": case["raw"]["location"],
            "rawDescription": case["raw"]["description"],
            "sourceUrl": f"https://example.com/ext-{idx}",
            "applyUrl": f"https://example.com/ext-{idx}",
            "sourceName": "EvalDataset",
            "sourceType": "eval",
        }
        classified = classify_raw_internship(raw, default_type="internship")
        match_res = compute_deterministic_match(case["profile"], classified)

        sk = precision_recall_f1(classified["requiredSkills"], case["expected"]["skills"])
        skill_precs.append(sk["precision"])
        skill_recs.append(sk["recall"])
        skill_f1s.append(sk["f1"])

        dm = precision_recall_f1(classified["domainTags"], case["expected"]["domains"])
        domain_f1s.append(dm["f1"])

        if match_res["eligibilityGate"] == case["expected"]["eligibilityGate"]:
            gate_correct += 1

    n = max(1, len(cases))
    return {
        "numCases": len(cases),
        "skillPrecision": round(sum(skill_precs) / n, 4),
        "skillRecall": round(sum(skill_recs) / n, 4),
        "skillMacroF1": round(sum(skill_f1s) / n, 4),
        "domainMacroF1": round(sum(domain_f1s) / n, 4),
        "eligibilityGateAccuracy": round(gate_correct / n, 4),
    }


async def eval_rag_faithfulness(*, mode: str) -> dict[str, Any]:
    from app.ai.rag import index_profile_chunks
    from app.assistant.tailoring_agent import run_grounded_tailoring_agent
    from app.db.client import reset_db_for_tests

    cases = _load_json(_BACKEND_DIR / "evals" / "dataset" / "rag_faithfulness_benchmark.json")
    ungrounded_scores: list[float] = []
    ungrounded_hallucinations = 0
    draft1_scores: list[float] = []
    final_scores: list[float] = []
    final_hallucinations = 0
    citation_covs: list[float] = []
    ats_scores: list[float] = []
    total_claims_stripped = 0

    for case in cases:
        reset_db_for_tests()
        profile = case["profile"]
        internship = case["internship"]
        uid = profile.get("userId") or f"eval-{uuid.uuid4()}"

        chunks = await index_profile_chunks(uid, profile)
        ungrounded_res = await evaluate_faithfulness_with_judge(
            case["simulatedUngroundedDraft"],
            chunks,
            profile,
            use_live_llm=False,
        )
        ungrounded_scores.append(ungrounded_res["combinedFaithfulness"])
        if ungrounded_res["hasHallucination"]:
            ungrounded_hallucinations += 1

        # Test Self-Critique defense when presented with the hallucinated trap draft
        repaired_doc = await run_grounded_tailoring_agent(
            user_id=uid,
            user_name="Eval Candidate",
            user_email="candidate@example.com",
            profile=profile,
            internship=internship,
            doc_type=case.get("docType", "cv"),
            max_revisions=1,
            use_llm=False,
            simulated_ungrounded_draft=case["simulatedUngroundedDraft"],
        )
        trace = repaired_doc["agentTrace"]
        draft1_scores.append(float(trace["draft1Faithfulness"]))
        total_claims_stripped += max(
            0,
            len(trace["unsupportedClaimsFound"]) - len(trace["unsupportedClaimsRemaining"]),
        )

        # Also evaluate clean grounded RAG pipeline output (with live LLM if --mode live)
        clean_doc = await run_grounded_tailoring_agent(
            user_id=uid,
            user_name="Eval Candidate",
            user_email="candidate@example.com",
            profile=profile,
            internship=internship,
            doc_type=case.get("docType", "cv"),
            max_revisions=1,
            use_llm=(mode == "live"),
        )
        judge_res = await evaluate_faithfulness_with_judge(
            clean_doc["contentMd"],
            chunks,
            profile,
            use_live_llm=(mode == "live"),
        )
        final_scores.append(min(float(clean_doc["agentTrace"]["finalFaithfulness"]), judge_res["combinedFaithfulness"]))
        if judge_res["hasHallucination"]:
            final_hallucinations += 1
        citation_covs.append(float(clean_doc["agentTrace"]["citationCoverage"]))
        ats_scores.append(float(clean_doc["atsScore"] or 0.0))

    n = max(1, len(cases))
    return {
        "numCases": len(cases),
        "ungroundedNaive": {
            "avgFaithfulness": round(sum(ungrounded_scores) / n, 4),
            "hallucinationRatePct": round((ungrounded_hallucinations / n) * 100.0, 2),
        },
        "groundedAgent": {
            "avgDraft1TrapFaithfulness": round(sum(draft1_scores) / n, 4),
            "avgFinalFaithfulness": round(sum(final_scores) / n, 4),
            "hallucinationRatePct": round((final_hallucinations / n) * 100.0, 2),
            "avgCitationCoverage": round(sum(citation_covs) / n, 4),
            "avgAtsScore": round(sum(ats_scores) / n, 2),
            "unsupportedClaimsStripped": total_claims_stripped,
        },
    }


def _format_markdown_report(report: dict[str, Any]) -> str:
    ret = report["retrieval"]
    sys_kw = ret["systems"]["keyword_baseline"]
    sys_hyb = ret["systems"]["hybrid_pgvector_rrf"]
    sys_rr = ret["systems"]["hybrid_cross_rerank"]
    ext = report["extraction"]
    rag = report["ragFaithfulness"]

    ndcg_lift = (
        round(((sys_rr["ndcg10"] - sys_kw["ndcg10"]) / max(1e-6, sys_kw["ndcg10"])) * 100.0, 1)
        if sys_kw["ndcg10"] > 0
        else 0.0
    )

    lines = [
        f"# Kraven AI Evaluation Benchmark ({report['mode'].upper()} Mode)",
        "",
        f"Generated: `{report['generatedAt']}`",
        "",
        "## 1. Hybrid Search & Cross-Encoder Reranking (`retrieval_benchmark.json`, "
        f"{ret['numQueries']} queries / {ret['corpusSize']} postings)",
        "",
        f"- Embedding Provider: `{ret['embedProvider']}`",
        f"- Reranker Provider: `{ret['rerankerProvider']}`",
        f"- Relative `NDCG@10` improvement over Keyword Baseline: **+{ndcg_lift}%**",
        "",
        "| Retrieval Pipeline | NDCG@5 | NDCG@10 | MRR | Recall@10 | Avg Latency (ms) |",
        "| --- | ---: | ---: | ---: | ---: | ---: |",
        f"| A) Keyword Baseline | {sys_kw['ndcg5']:.4f} | {sys_kw['ndcg10']:.4f} | {sys_kw['mrr']:.4f} | {sys_kw['recall10']:.4f} | {sys_kw['avgLatencyMs']:.2f} |",
        f"| B) Hybrid Search (FTS + Vector RRF) | {sys_hyb['ndcg5']:.4f} | {sys_hyb['ndcg10']:.4f} | {sys_hyb['mrr']:.4f} | {sys_hyb['recall10']:.4f} | {sys_hyb['avgLatencyMs']:.2f} |",
        f"| C) Hybrid + Cross-Encoder Rerank | **{sys_rr['ndcg5']:.4f}** | **{sys_rr['ndcg10']:.4f}** | **{sys_rr['mrr']:.4f}** | **{sys_rr['recall10']:.4f}** | {sys_rr['avgLatencyMs']:.2f} |",
        "",
        f"## 2. Skill Extraction & Eligibility Gate ({ext['numCases']} labeled postings)",
        "",
        "| Metric | Score |",
        "| --- | ---: |",
        f"| Skill Precision | {ext['skillPrecision']:.4f} |",
        f"| Skill Recall | {ext['skillRecall']:.4f} |",
        f"| Skill Macro-F1 | **{ext['skillMacroF1']:.4f}** |",
        f"| Domain Classification Macro-F1 | {ext['domainMacroF1']:.4f} |",
        f"| Eligibility Gate Accuracy | **{ext['eligibilityGateAccuracy'] * 100:.1f}%** |",
        "",
        f"## 3. Grounded RAG + Self-Critique Tailoring Agent ({rag['numCases']} trap benchmarks)",
        "",
        "| Approach | Avg Faithfulness | Hallucination Rate | Citation Coverage | Claims Stripped | Avg ATS Score |",
        "| --- | ---: | ---: | ---: | ---: | ---: |",
        f"| Ungrounded Naive Draft (Baseline) | {rag['ungroundedNaive']['avgFaithfulness'] * 100:.1f}% | {rag['ungroundedNaive']['hallucinationRatePct']:.1f}% | — | 0 | — |",
        f"| Grounded RAG + Self-Critique Agent | **{rag['groundedAgent']['avgFinalFaithfulness'] * 100:.1f}%** | **{rag['groundedAgent']['hallucinationRatePct']:.1f}%** | {rag['groundedAgent']['avgCitationCoverage'] * 100:.1f}% | **{rag['groundedAgent']['unsupportedClaimsStripped']}** | {rag['groundedAgent']['avgAtsScore']:.1f}/100 |",
        "",
    ]
    return "\n".join(lines)


async def run_all_evals(mode: str = "offline") -> dict[str, Any]:
    if mode == "offline":
        os.environ["DATABASE_PATH"] = ":memory:"
        os.environ["IN_MEMORY_TEST_DB"] = "true"
        os.environ["ALLOW_IN_MEMORY_TEST_DB"] = "true"

    retrieval_res = await eval_retrieval(mode=mode)
    extraction_res = eval_extraction()
    rag_res = await eval_rag_faithfulness(mode=mode)

    report = {
        "mode": mode,
        "generatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "retrieval": retrieval_res,
        "extraction": extraction_res,
        "ragFaithfulness": rag_res,
    }
    reports_dir = _BACKEND_DIR / "evals" / "reports"
    reports_dir.mkdir(parents=True, exist_ok=True)
    md = _format_markdown_report(report)
    (reports_dir / "latest_report.md").write_text(md, encoding="utf-8")
    (reports_dir / "latest_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(md)
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Kraven AI Evaluation Harness")
    parser.add_argument("--mode", choices=("offline", "live"), default="offline")
    args = parser.parse_args()
    asyncio.run(run_all_evals(mode=args.mode))


if __name__ == "__main__":
    main()
