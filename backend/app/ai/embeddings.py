from __future__ import annotations

import hashlib
import json
import math
import re
from typing import Any
from urllib.parse import quote

import httpx

from app.ai.orchestrator import get_effective_credentials
from app.config import is_in_memory_test_db
from app.db.client import get_db_client
from app.security.logger import log_event, redact_secrets

EMBEDDING_DIM = 768

_CONCEPT_GROUPS: tuple[tuple[str, tuple[str, ...]], ...] = (
    (
        "concept_deep_learning",
        (
            "pytorch",
            "tensorflow",
            "keras",
            "deep learning",
            "neural network",
            "neural networks",
            "backpropagation",
            "transformer",
            "transformers",
            "cnn",
            "computer vision",
        ),
    ),
    (
        "concept_semantic_rag",
        (
            "rag",
            "retrieval augmented",
            "retrieval-augmented",
            "vector database",
            "vector search",
            "pgvector",
            "pinecone",
            "qdrant",
            "faiss",
            "chromadb",
            "embeddings",
            "embedding",
            "semantic search",
            "hybrid search",
            "rerank",
            "reranking",
            "cross-encoder",
        ),
    ),
    (
        "concept_llm_genai",
        (
            "llm",
            "large language model",
            "large language models",
            "generative ai",
            "genai",
            "langchain",
            "langgraph",
            "agentic",
            "ai agent",
            "ai agents",
            "prompt engineering",
            "fine-tuning",
            "lora",
            "vllm",
            "evals",
        ),
    ),
    (
        "concept_data_science",
        (
            "data science",
            "data scientist",
            "data analyst",
            "analytics",
            "business intelligence",
            "tableau",
            "power bi",
            "pandas",
            "numpy",
            "scikit-learn",
            "sklearn",
            "statistical",
            "statistics",
            "a/b testing",
            "visualization",
        ),
    ),
    (
        "concept_backend_api",
        (
            "fastapi",
            "django",
            "flask",
            "rest api",
            "microservices",
            "backend",
            "back-end",
            "express",
            "spring boot",
            "postgresql",
            "postgres",
            "graphql",
        ),
    ),
    (
        "concept_frontend_ui",
        (
            "react",
            "next.js",
            "nextjs",
            "typescript",
            "javascript",
            "frontend",
            "front-end",
            "tailwind",
            "vite",
            "framer motion",
        ),
    ),
    (
        "concept_cloud_mlops",
        (
            "docker",
            "kubernetes",
            "ci/cd",
            "github actions",
            "terraform",
            "aws",
            "gcp",
            "azure",
            "mlops",
            "devops",
            "sre",
        ),
    ),
    ("concept_city_bangalore", ("bangalore", "bengaluru", "blr", "karnataka")),
    ("concept_city_sf", ("san francisco", "bay area", "palo alto", "mountain view")),
    ("concept_city_nyc", ("new york", "nyc", "manhattan", "brooklyn")),
    ("concept_city_london", ("london", "united kingdom")),
    ("concept_research", ("research", "arxiv", "publication", "publications", "thesis", "ablation")),
)

_CONCEPT_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    (
        concept_id,
        re.compile(
            r"(?<![a-z0-9])(?:" + "|".join(re.escape(term) for term in terms) + r")(?![a-z0-9])",
            re.IGNORECASE,
        ),
    )
    for concept_id, terms in _CONCEPT_GROUPS
]

_TOKEN_RX = re.compile(r"[a-z0-9][a-z0-9+#._/-]{0,30}")


def _l2_normalize(vec: list[float]) -> list[float]:
    norm = math.sqrt(sum(v * v for v in vec))
    if norm <= 1e-12:
        return vec
    return [v / norm for v in vec]


def _hash_feature(vec: list[float], feature: str, weight: float) -> None:
    digest = hashlib.sha256(feature.encode("utf-8")).digest()
    for slot in range(2):
        offset = slot * 6
        idx = int.from_bytes(digest[offset : offset + 4], "little") % len(vec)
        sign = 1.0 if (digest[offset + 4] & 1) == 0 else -1.0
        vec[idx] += sign * weight


def deterministic_embed_text(text: str, dim: int = EMBEDDING_DIM) -> list[float]:
    vec = [0.0] * dim
    cleaned = (text or "").strip().lower()
    if not cleaned:
        return vec

    tokens = [tok.strip(".,;:!?()[]{}\"'") for tok in _TOKEN_RX.findall(cleaned)]
    tokens = [t for t in tokens if len(t) >= 2]

    for tok in tokens:
        _hash_feature(vec, f"u:{tok}", 1.0)
    for idx in range(len(tokens) - 1):
        _hash_feature(vec, f"b:{tokens[idx]}_{tokens[idx + 1]}", 0.7)

    for concept_id, rx in _CONCEPT_PATTERNS:
        hits = len(rx.findall(cleaned))
        if hits > 0:
            _hash_feature(vec, f"c:{concept_id}", min(4.5, 2.2 + 0.6 * min(hits, 3)))

    return _l2_normalize(vec)


def format_pgvector(vec: list[float]) -> str:
    return "[" + ",".join(f"{float(v):.6f}" for v in vec) + "]"


def parse_pgvector(val: Any) -> list[float] | None:
    if val is None:
        return None
    if isinstance(val, list):
        try:
            return [float(x) for x in val]
        except Exception:
            return None
    if isinstance(val, str):
        raw = val.strip()
        if not raw.startswith("[") or not raw.endswith("]"):
            return None
        inner = raw[1:-1].strip()
        if not inner:
            return []
        try:
            return [float(part) for part in inner.split(",")]
        except Exception:
            return None
    return None


def cosine_similarity(a: list[float] | None, b: list[float] | None) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = 0.0
    na = 0.0
    nb = 0.0
    for x, y in zip(a, b):
        dot += x * y
        na += x * x
        nb += y * y
    denom = math.sqrt(na) * math.sqrt(nb)
    if denom <= 1e-12:
        return 0.0
    return max(-1.0, min(1.0, dot / denom))


def _json_list(val: Any) -> list[str]:
    if isinstance(val, list):
        return [str(x) for x in val if x]
    if isinstance(val, str) and val.strip():
        try:
            parsed = json.loads(val)
            if isinstance(parsed, list):
                return [str(x) for x in parsed if x]
        except Exception:
            pass
    return []


def build_internship_embedding_text(item: dict[str, Any]) -> str:
    skills = _json_list(item.get("requiredSkills") or item.get("required_skills_json"))
    domains = _json_list(item.get("domainTags") or item.get("domain_tags_json"))
    desc = str(item.get("cleanedDescription") or item.get("cleaned_description") or "")[:2500]
    parts = [
        f"Role: {item.get('title') or ''}",
        f"Company: {item.get('company') or ''}",
        f"Type: {item.get('opportunityType') or item.get('opportunity_type') or 'internship'}",
        f"Location: {item.get('location') or ''} ({item.get('region') or ''}, {item.get('workMode') or item.get('work_mode') or ''})",
        f"Domains: {', '.join(domains)}" if domains else "",
        f"Required Skills: {', '.join(skills)}" if skills else "",
        f"Experience: {item.get('experienceLevel') or item.get('experience_level') or ''}",
        desc,
    ]
    return "\n".join(p for p in parts if p).strip()


def build_profile_query_text(profile: dict[str, Any]) -> str:
    projects = profile.get("projects") or []
    proj_text = "; ".join(
        f"{p.get('name', '')}: {p.get('description', '')} ({', '.join(p.get('techStack') or [])})"
        for p in projects[:4]
    )
    parts = [
        str(profile.get("headline") or ""),
        f"Skills: {', '.join(profile.get('skills') or [])}" if profile.get("skills") else "",
        f"Domains: {', '.join(profile.get('targetDomains') or [])}" if profile.get("targetDomains") else "",
        f"Preferred Regions: {', '.join(profile.get('targetRegions') or [])}" if profile.get("targetRegions") else "",
        f"Projects: {proj_text}" if proj_text else "",
        str(profile.get("resumeRawText") or "")[:1200],
    ]
    return "\n".join(p for p in parts if p).strip()


async def _call_gemini_batch_embed(
    texts: list[str],
    *,
    api_key: str,
    model: str,
    task_type: str,
    dim: int = EMBEDDING_DIM,
) -> list[list[float]]:
    enc_model = quote(model, safe="")
    enc_key = quote(api_key, safe="")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{enc_model}:batchEmbedContents?key={enc_key}"
    vectors: list[list[float]] = []
    async with httpx.AsyncClient(timeout=25.0) as client:
        for start in range(0, len(texts), 50):
            batch = texts[start : start + 50]
            requests_payload = [
                {
                    "model": f"models/{model}",
                    "content": {"parts": [{"text": (t or " ").strip()[:6000]}]},
                    "taskType": task_type,
                    "outputDimensionality": dim,
                }
                for t in batch
            ]
            res = await client.post(url, json={"requests": requests_payload})
            if res.status_code >= 400:
                raise RuntimeError(f"HTTP {res.status_code}: {redact_secrets(res.text)[:240]}")
            data = res.json()
            embeddings = data.get("embeddings") or []
            if len(embeddings) != len(batch):
                raise RuntimeError(f"Expected {len(batch)} embeddings, got {len(embeddings)}")
            for emb in embeddings:
                vals = [float(x) for x in (emb.get("values") or [])]
                if len(vals) != dim:
                    raise RuntimeError(f"Expected dim {dim}, got {len(vals)}")
                vectors.append(_l2_normalize(vals))
    return vectors


async def embed_texts(
    texts: list[str],
    *,
    task_type: str = "RETRIEVAL_DOCUMENT",
    user_id: str | None = None,
    access_token: str | None = None,
    force_deterministic: bool = False,
) -> tuple[list[list[float]], str]:
    if not texts:
        return [], "none"

    if force_deterministic or is_in_memory_test_db():
        return [deterministic_embed_text(t) for t in texts], "local-semantic-hash-768"

    creds = await get_effective_credentials(user_id, access_token)
    gemini_key = creds.keys.get("gemini", "")
    if not gemini_key:
        return [deterministic_embed_text(t) for t in texts], "local-semantic-hash-768"

    for model in ("gemini-embedding-001", "text-embedding-004"):
        try:
            vectors = await _call_gemini_batch_embed(
                texts,
                api_key=gemini_key,
                model=model,
                task_type=task_type,
            )
            return vectors, f"gemini ({model})"
        except Exception as exc:
            log_event(
                "warn",
                "embedding_fallback",
                {"model": model, "error": redact_secrets(str(exc))},
            )

    return [deterministic_embed_text(t) for t in texts], "local-semantic-hash-768"


async def embed_and_store_internships(
    user_id: str,
    rows: list[dict[str, Any]],
    *,
    access_token: str | None = None,
) -> dict[str, Any]:
    if not rows:
        return {"embeddedCount": 0, "provider": "none"}

    db = get_db_client(access_token)
    embedded_count = 0
    last_provider = "none"

    for start in range(0, len(rows), 25):
        batch = rows[start : start + 25]
        texts = [build_internship_embedding_text(row) for row in batch]
        vectors, provider = await embed_texts(
            texts,
            task_type="RETRIEVAL_DOCUMENT",
            user_id=user_id,
            access_token=access_token,
        )
        last_provider = provider
        for row, vec in zip(batch, vectors):
            row_id = row.get("id")
            if not row_id:
                continue
            try:
                await (
                    db.table("kraven_internships")
                    .update({"embedding": format_pgvector(vec)})
                    .eq("id", str(row_id))
                    .eq("user_id", user_id)
                    .execute()
                )
                embedded_count += 1
            except Exception as exc:
                log_event(
                    "warn",
                    "embedding_store_failed",
                    {"internshipId": str(row_id), "error": redact_secrets(str(exc))},
                )

    return {"embeddedCount": embedded_count, "provider": last_provider}
