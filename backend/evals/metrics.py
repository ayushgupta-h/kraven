from __future__ import annotations

import math
from typing import Any, Iterable

from pydantic import BaseModel, Field

from app.ai.orchestrator import complete_json
from app.assistant.tailoring_agent import verify_draft_grounding


def dcg_at_k(relevances: list[float], k: int) -> float:
    total = 0.0
    for idx, rel in enumerate(relevances[:k], start=1):
        gain = (2.0 ** float(rel)) - 1.0 if rel > 0 else 0.0
        total += gain / math.log2(idx + 1)
    return total


def ndcg_at_k(relevances: list[float], k: int, ideal_relevances: list[float] | None = None) -> float:
    ideal_src = sorted(ideal_relevances if ideal_relevances is not None else relevances, reverse=True)
    ideal_dcg = dcg_at_k(ideal_src, k)
    if ideal_dcg <= 1e-12:
        return 0.0
    return round(dcg_at_k(relevances, k) / ideal_dcg, 4)


def mean_reciprocal_rank(ranked_relevances: list[float], threshold: float = 1.0) -> float:
    for idx, rel in enumerate(ranked_relevances, start=1):
        if rel >= threshold:
            return round(1.0 / idx, 4)
    return 0.0


def recall_at_k(ranked_ids: list[str], relevant_ids: Iterable[str], k: int) -> float:
    rel_set = {str(r) for r in relevant_ids}
    if not rel_set:
        return 0.0
    hits = len({str(i) for i in ranked_ids[:k]} & rel_set)
    return round(hits / len(rel_set), 4)


def _average_ranks(vals: list[float]) -> list[float]:
    indexed = sorted(enumerate(vals), key=lambda x: x[1])
    ranks = [0.0] * len(vals)
    i = 0
    while i < len(indexed):
        j = i
        while j + 1 < len(indexed) and indexed[j + 1][1] == indexed[i][1]:
            j += 1
        avg_rank = (i + j) / 2.0 + 1.0
        for pos in range(i, j + 1):
            ranks[indexed[pos][0]] = avg_rank
        i = j + 1
    return ranks


def spearman_rank_correlation(xs: list[float], ys: list[float]) -> float:
    if len(xs) != len(ys) or len(xs) < 2:
        return 0.0
    rx = _average_ranks(xs)
    ry = _average_ranks(ys)
    mx = sum(rx) / len(rx)
    my = sum(ry) / len(ry)
    num = sum((a - mx) * (b - my) for a, b in zip(rx, ry))
    dx = math.sqrt(sum((a - mx) ** 2 for a in rx))
    dy = math.sqrt(sum((b - my) ** 2 for b in ry))
    if dx * dy <= 1e-12:
        return 0.0
    return round(max(-1.0, min(1.0, num / (dx * dy))), 4)


def precision_recall_f1(predicted: Iterable[str], expected: Iterable[str]) -> dict[str, float]:
    pred_set = {str(x).strip().lower() for x in predicted if str(x).strip()}
    exp_set = {str(x).strip().lower() for x in expected if str(x).strip()}
    if not pred_set and not exp_set:
        return {"precision": 1.0, "recall": 1.0, "f1": 1.0}
    if not pred_set or not exp_set:
        return {"precision": 0.0, "recall": 0.0, "f1": 0.0}
    tp = len(pred_set & exp_set)
    prec = tp / len(pred_set)
    rec = tp / len(exp_set)
    f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
    return {"precision": round(prec, 4), "recall": round(rec, 4), "f1": round(f1, 4)}


class _FaithfulnessJudgeOutput(BaseModel):
    faithfulnessScore: float = Field(ge=0.0, le=1.0)
    hallucinatedClaims: list[str] = Field(default_factory=list)
    verdict: str = "PASS"


async def evaluate_faithfulness_with_judge(
    draft_md: str,
    evidence_chunks: list[dict[str, Any]],
    profile: dict[str, Any],
    *,
    use_live_llm: bool = False,
) -> dict[str, Any]:
    det = verify_draft_grounding(draft_md, evidence_chunks, profile)
    llm_judge: dict[str, Any] | None = None
    if use_live_llm:
        evidence_text = "\n".join(f"[{c['sourceId']}] {c['content']}" for c in evidence_chunks)
        try:
            judged, provider, model = await complete_json(
                task_type="eval_faithfulness_judge",
                system_prompt=(
                    "You are an impartial LLM-as-a-Judge evaluator scoring groundedness of a resume/cover letter. "
                    "Penalize any skill, framework, metric, or project NOT supported in <verified_evidence>."
                ),
                user_prompt=(
                    f"<verified_evidence>\n{evidence_text}\n</verified_evidence>\n\n"
                    f"<draft>\n{draft_md[:3500]}\n</draft>\n\n"
                    'Return JSON: {"faithfulnessScore": 0.0..1.0, "hallucinatedClaims": string[], "verdict": "PASS"|"FAIL"}'
                ),
                schema=_FaithfulnessJudgeOutput,
                temperature=0.0,
                max_tokens=500,
            )
            llm_judge = {**judged.model_dump(), "provider": f"{provider} ({model})"}
        except Exception as exc:
            llm_judge = {"error": str(exc)}

    combined_score = det["faithfulnessScore"]
    if llm_judge and "faithfulnessScore" in llm_judge:
        combined_score = round(min(det["faithfulnessScore"], float(llm_judge["faithfulnessScore"])), 4)

    return {
        **det,
        "combinedFaithfulness": combined_score,
        "hasHallucination": bool(det["unsupportedClaims"])
        or bool((llm_judge or {}).get("hallucinatedClaims")),
        "llmJudge": llm_judge,
    }
