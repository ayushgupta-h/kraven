from __future__ import annotations

import re
from typing import Any

import httpx
from pydantic import BaseModel, Field

from app.ai.embeddings import _CONCEPT_PATTERNS, cosine_similarity, deterministic_embed_text
from app.ai.orchestrator import complete_json, get_effective_credentials
from app.config import is_in_memory_test_db
from app.security.logger import log_event, redact_secrets

_WORD_RX = re.compile(r"[a-z0-9][a-z0-9+#.-]{1,25}")
_STOPWORDS = frozenset(
    {"and", "or", "the", "for", "with", "in", "on", "at", "to", "of", "by", "an", "as", "is", "intern", "internship"}
)


class _DocScore(BaseModel):
    index: int = Field(ge=0)
    score: float = Field(ge=0.0, le=1.0)


class _ListwiseRerankOutput(BaseModel):
    scores: list[_DocScore] = Field(default_factory=list)


def _tokens(text: str) -> list[str]:
    return [
        t.strip(".,;:!?()[]{}\"'")
        for t in _WORD_RX.findall((text or "").lower())
        if len(t) >= 2 and t.strip(".,;:!?()[]{}\"'") not in _STOPWORDS
    ]


def deterministic_cross_score(
    query: str,
    doc_text: str,
    *,
    title: str = "",
    skills: list[str] | None = None,
    base_rrf: float = 0.0,
    vector_sim: float = 0.0,
) -> float:
    q_clean = (query or "").strip().lower()
    d_clean = (doc_text or "").strip().lower()
    if not q_clean or not d_clean:
        return max(0.0, min(1.0, vector_sim * 0.7 + base_rrf * 10.0))

    q_toks = _tokens(q_clean)
    if not q_toks:
        return 0.0

    q_set = set(q_toks)
    d_toks = _tokens(d_clean)
    d_set = set(d_toks)
    title_toks = set(_tokens(title))
    skill_toks = set(_tokens(" ".join(skills or [])))

    exact_phrase = 1.0 if len(q_clean) >= 4 and q_clean in d_clean else 0.0
    title_phrase = 1.0 if len(q_clean) >= 4 and q_clean in (title or "").lower() else 0.0
    term_coverage = len(q_set & d_set) / max(1, len(q_set))
    title_coverage = len(q_set & title_toks) / max(1, len(q_set))
    skill_coverage = len(q_set & skill_toks) / max(1, len(q_set))

    q_bigrams = {f"{q_toks[i]}_{q_toks[i + 1]}" for i in range(len(q_toks) - 1)}
    d_bigrams = {f"{d_toks[i]}_{d_toks[i + 1]}" for i in range(len(d_toks) - 1)}
    bigram_cov = (len(q_bigrams & d_bigrams) / len(q_bigrams)) if q_bigrams else 0.0

    q_concepts = {cid for cid, rx in _CONCEPT_PATTERNS if rx.search(q_clean)}
    d_concepts = {cid for cid, rx in _CONCEPT_PATTERNS if rx.search(d_clean)}
    concept_cov = (len(q_concepts & d_concepts) / len(q_concepts)) if q_concepts else 0.0

    dense_sim = max(0.0, vector_sim)
    if dense_sim == 0.0:
        dense_sim = max(0.0, cosine_similarity(deterministic_embed_text(q_clean), deterministic_embed_text(d_clean)))

    rrf_norm = min(1.0, base_rrf * 30.0)
    raw = (
        0.10 * term_coverage
        + 0.14 * title_coverage
        + 0.18 * skill_coverage
        + 0.04 * bigram_cov
        + 0.18 * concept_cov
        + 0.22 * dense_sim
        + 0.12 * rrf_norm
        + 0.01 * exact_phrase
        + 0.01 * title_phrase
    )
    return round(max(0.0, min(1.0, raw)), 4)


async def _call_jina_rerank(query: str, texts: list[str], api_key: str) -> list[float]:
    async with httpx.AsyncClient(timeout=18.0) as client:
        res = await client.post(
            "https://api.jina.ai/v1/rerank",
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
            json={
                "model": "jina-reranker-v2-base-multilingual",
                "query": query,
                "documents": texts,
                "top_n": len(texts),
            },
        )
    if res.status_code >= 400:
        raise RuntimeError(f"Jina HTTP {res.status_code}: {redact_secrets(res.text)[:200]}")
    scores = [0.0] * len(texts)
    for item in res.json().get("results") or []:
        idx = int(item.get("index", -1))
        if 0 <= idx < len(texts):
            scores[idx] = max(0.0, min(1.0, float(item.get("relevance_score", 0.0))))
    return scores


async def _call_cohere_rerank(query: str, texts: list[str], api_key: str) -> list[float]:
    async with httpx.AsyncClient(timeout=18.0) as client:
        res = await client.post(
            "https://api.cohere.com/v2/rerank",
            headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
            json={
                "model": "rerank-v3.5",
                "query": query,
                "documents": texts,
                "top_n": len(texts),
            },
        )
    if res.status_code >= 400:
        raise RuntimeError(f"Cohere HTTP {res.status_code}: {redact_secrets(res.text)[:200]}")
    scores = [0.0] * len(texts)
    for item in res.json().get("results") or []:
        idx = int(item.get("index", -1))
        if 0 <= idx < len(texts):
            scores[idx] = max(0.0, min(1.0, float(item.get("relevance_score", 0.0))))
    return scores


async def _call_hf_rerank(query: str, texts: list[str], api_key: str) -> list[float]:
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    scores: list[float] = []
    async with httpx.AsyncClient(timeout=20.0) as client:
        payload = {"inputs": [{"text": query, "text_pair": t[:1800]} for t in texts]}
        res = await client.post(
            "https://router.huggingface.co/hf-inference/models/BAAI/bge-reranker-v2-m3",
            headers=headers,
            json=payload,
        )
        if res.status_code >= 400:
            raise RuntimeError(f"HF HTTP {res.status_code}: {redact_secrets(res.text)[:200]}")
        data = res.json()
        if isinstance(data, list):
            for entry in data:
                if isinstance(entry, list) and entry:
                    entry = entry[0]
                if isinstance(entry, dict) and "score" in entry:
                    scores.append(max(0.0, min(1.0, float(entry["score"]))))
                else:
                    scores.append(0.0)
    if len(scores) != len(texts):
        raise RuntimeError("HF reranker returned mismatched score count")
    return scores


async def _call_llm_listwise_rerank(
    query: str,
    docs: list[dict[str, Any]],
    *,
    user_id: str | None,
    access_token: str | None,
) -> tuple[list[float], str]:
    snippets = "\n".join(
        f"[{idx}] Title: {d.get('title') or ''} | Skills: {', '.join(d.get('skills') or [])} | Snippet: {str(d.get('text') or '')[:320]}"
        for idx, d in enumerate(docs[:15])
    )
    out, provider, model = await complete_json(
        user_id=user_id,
        access_token=access_token,
        task_type="cross_encoder_rerank",
        system_prompt=(
            "You are a precision search reranker. Score how well each numbered job candidate matches the query from 0.0 to 1.0. "
            "Reward direct role, stack, domain, and city/location alignment."
        ),
        user_prompt=(
            f"Query: {query}\n\n"
            f"Candidates:\n{snippets}\n\n"
            'Return JSON: {"scores": [{"index": 0, "score": 0.92}, ...]} for all indices.'
        ),
        schema=_ListwiseRerankOutput,
        temperature=0.0,
        max_tokens=700,
    )
    scores = [0.0] * len(docs)
    for item in out.scores:
        if 0 <= item.index < len(docs):
            scores[item.index] = max(0.0, min(1.0, float(item.score)))
    return scores, f"llm-listwise ({provider}:{model})"


async def rerank_documents(
    query: str,
    docs: list[dict[str, Any]],
    *,
    top_k: int = 20,
    user_id: str | None = None,
    access_token: str | None = None,
    allow_llm_fallback: bool = True,
) -> tuple[list[dict[str, Any]], str]:
    if not docs:
        return [], "none"

    candidates = [dict(d) for d in docs[:30]]
    base_scores = [
        deterministic_cross_score(
            query,
            str(d.get("text") or ""),
            title=str(d.get("title") or ""),
            skills=list(d.get("skills") or []),
            base_rrf=float(d.get("rrfScore") or 0.0),
            vector_sim=float(d.get("vectorSimilarity") or 0.0),
        )
        for d in candidates
    ]

    provider_label = "cross-feature-reranker"
    model_scores: list[float] | None = None

    if not is_in_memory_test_db():
        creds = await get_effective_credentials(user_id, access_token)
        pref = (creds.rerankerProvider or "auto").strip().lower()
        r_key = creds.rerankerKey or ""
        texts = [str(d.get("text") or "")[:2200] for d in candidates]

        try:
            if r_key and pref in ("auto", "jina"):
                model_scores = await _call_jina_rerank(query, texts, r_key)
                provider_label = "jina-reranker-v2"
            elif r_key and pref == "cohere":
                model_scores = await _call_cohere_rerank(query, texts, r_key)
                provider_label = "cohere-rerank-v3.5"
            elif r_key and pref == "huggingface":
                model_scores = await _call_hf_rerank(query, texts, r_key)
                provider_label = "hf-bge-reranker-v2-m3"
            elif allow_llm_fallback and pref in ("auto", "llm") and any(creds.keys.values()):
                model_scores, provider_label = await _call_llm_listwise_rerank(
                    query,
                    candidates,
                    user_id=user_id,
                    access_token=access_token,
                )
        except Exception as exc:
            log_event(
                "warn",
                "reranker_fallback",
                {"provider": pref, "error": redact_secrets(str(exc))},
            )
            model_scores = None
            provider_label = "cross-feature-reranker"

    for idx, doc in enumerate(candidates):
        if model_scores is not None:
            blended = round(0.75 * model_scores[idx] + 0.25 * base_scores[idx], 4)
        else:
            blended = base_scores[idx]
        doc["rerankScore"] = blended
        doc["rerankerProvider"] = provider_label

    candidates.sort(
        key=lambda d: (
            float(d.get("rerankScore") or 0.0),
            float(d.get("rrfScore") or 0.0),
            float(d.get("vectorSimilarity") or 0.0),
        ),
        reverse=True,
    )
    return candidates[:top_k], provider_label
