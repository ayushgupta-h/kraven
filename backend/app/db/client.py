from __future__ import annotations

import asyncio
import copy
from datetime import datetime, timezone
from typing import Any
from urllib.parse import urlencode

import httpx

from app.config import get_supabase_config, is_in_memory_test_db

_LOOP_HTTP_CLIENTS: dict[int, httpx.AsyncClient] = {}


def _get_shared_http_client() -> httpx.AsyncClient:
    loop_key = id(asyncio.get_running_loop())
    client = _LOOP_HTTP_CLIENTS.get(loop_key)
    if client is None or client.is_closed:
        client = httpx.AsyncClient(
            timeout=httpx.Timeout(25.0, connect=10.0),
            limits=httpx.Limits(max_connections=30, max_keepalive_connections=15),
        )
        _LOOP_HTTP_CLIENTS[loop_key] = client
    return client

_TABLES = (
    "kraven_settings",
    "kraven_profiles",
    "kraven_internships",
    "kraven_discovery_runs",
    "kraven_jobs",
    "kraven_match_evaluations",
    "kraven_applications",
    "kraven_application_events",
    "kraven_generated_documents",
    "kraven_interview_sessions",
    "kraven_skill_gap_snapshots",
    "kraven_ai_call_logs",
    "kraven_profile_chunks",
)

_DEFAULTS: dict[str, dict[str, Any]] = {
    "kraven_settings": {
        "provider_order": "groq,openrouter,gemini",
        "encrypted_groq_key": "",
        "encrypted_openrouter_key": "",
        "encrypted_gemini_key": "",
        "encrypted_firecrawl_key": "",
        "groq_model": "qwen/qwen3.8-27b",
        "openrouter_model": "nvidia/nemotron-3.5-lightning:free",
        "gemini_model": "gemini-2.5-flash",
        "reranker_provider": "auto",
        "encrypted_reranker_key": "",
    },
    "kraven_profiles": {
        "headline": "",
        "phone": "",
        "location": "",
        "academic_year": "",
        "graduation_date": "",
        "gpa": "",
        "degree": "",
        "institution": "",
        "major": "",
        "github_url": "",
        "linkedin_url": "",
        "portfolio_url": "",
        "work_authorization_json": "{}",
        "languages_json": "[]",
        "education_json": "[]",
        "projects_json": "[]",
        "experience_json": "[]",
        "skills_json": "[]",
        "target_domains_json": "[]",
        "target_regions_json": "[]",
        "preferred_work_modes_json": "[]",
        "dealbreakers_json": "[]",
        "resume_filename": "",
        "resume_raw_text": "",
        "recommended_roles_json": "[]",
    },
    "kraven_internships": {
        "opportunity_type": "internship",
        "domain_tags_json": "[]",
        "work_mode": "onsite",
        "region": "Global",
        "location": "Not specified",
        "is_paid": "unspecified",
        "stipend_min": None,
        "stipend_max": None,
        "stipend_currency": "",
        "stipend_text": "",
        "duration": "",
        "required_skills_json": "[]",
        "experience_level": "Student / Undergrad",
        "eligibility_notes": "",
        "academic_requirement": "",
        "deadline": None,
        "is_accepting_applications": 1,
        "status": "active",
        "unreachable_attempts": 0,
        "first_unreachable_at": None,
        "last_checked_at": None,
        "guard_verdict": "clean",
        "guard_flags_json": "[]",
        "cleaned_description": "",
        "contact_email": "",
        "embedding": None,
    },
    "kraven_discovery_runs": {
        "opportunity_type": "internship",
        "query": "",
        "domains_json": "[]",
        "regions_json": "[]",
        "sources_json": "[]",
        "custom_urls_json": "[]",
        "total_found": 0,
        "new_added": 0,
        "duplicates_skipped": 0,
        "expired_flagged": 0,
        "status": "running",
        "error": "",
        "completed_at": None,
    },
    "kraven_jobs": {
        "status": "queued",
        "progress": 0,
        "stage_message": "Queued",
        "payload_json": "{}",
        "result_json": None,
        "error": None,
        "attempts": 0,
        "completed_at": None,
    },
    "kraven_match_evaluations": {
        "eligibility_gate": "PASS",
        "eligibility_reason": "",
        "language_gate": "PASS",
        "language_reason": "",
        "deadline_gate": "PASS",
        "matching_skills_json": "[]",
        "missing_skills_json": "[]",
        "strengths_json": "[]",
        "gaps_json": "[]",
        "explanation": "",
        "ai_provider": "deterministic",
    },
    "kraven_applications": {
        "status": "saved",
        "applied_at": None,
        "deadline": None,
        "next_interview_at": None,
        "notes": "",
        "follow_up_count": 0,
    },
    "kraven_application_events": {"details": ""},
    "kraven_generated_documents": {
        "ats_score": None,
        "ats_report_json": None,
        "agent_trace_json": None,
        "ai_provider": "deterministic",
    },
    "kraven_profile_chunks": {
        "source_id": "",
        "chunk_type": "project",
        "title": "",
        "content": "",
        "embedding": None,
    },
    "kraven_interview_sessions": {
        "difficulty": "Technical",
        "questions_json": "[]",
        "messages_json": "[]",
        "feedback_json": None,
        "overall_rating": None,
        "status": "active",
        "ai_provider": "deterministic",
    },
    "kraven_skill_gap_snapshots": {
        "opportunity_type": "internship",
        "analyzed_count": 0,
        "excluded_vetoed_count": 0,
        "missing_skills_json": "[]",
        "roadmap_json": "[]",
        "recommended_projects_json": "[]",
        "ai_provider": "deterministic",
    },
    "kraven_ai_call_logs": {"fallback_from": "", "error": ""},
}

_store: dict[str, list[dict[str, Any]]] = {t: [] for t in _TABLES}


def reset_db_for_tests() -> None:
    for t in _TABLES:
        _store[t] = []


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _project_row(row: dict[str, Any], columns: str) -> dict[str, Any]:
    if not columns or columns.strip() == "*":
        return copy.deepcopy(row)
    cols = [c.strip() for c in columns.split(",") if c.strip()]
    return {c: copy.deepcopy(row.get(c)) for c in cols}


class InMemoryQuery:
    def __init__(self, table: str) -> None:
        self._table = table
        self._op = "select"
        self._columns = "*"
        self._payload: Any = None
        self._on_conflict: str | None = None
        self._ignore_duplicates = False
        self._return_rows = False
        self._single_mode: str | None = None
        self._filters: list[tuple[str, str, Any]] = []
        self._order_col: str | None = None
        self._order_desc = False
        self._limit_val: int | None = None

    def select(self, columns: str = "*") -> InMemoryQuery:
        if self._op in ("insert", "upsert", "update"):
            self._return_rows = True
            self._columns = columns
        else:
            self._op = "select"
            self._columns = columns
        return self

    def insert(self, payload: dict[str, Any] | list[dict[str, Any]]) -> InMemoryQuery:
        self._op = "insert"
        self._payload = payload
        return self

    def upsert(
        self,
        payload: dict[str, Any] | list[dict[str, Any]],
        on_conflict: str | None = None,
        ignore_duplicates: bool = False,
    ) -> InMemoryQuery:
        self._op = "upsert"
        self._payload = payload
        self._on_conflict = on_conflict
        self._ignore_duplicates = ignore_duplicates
        return self

    def update(self, patch: dict[str, Any]) -> InMemoryQuery:
        self._op = "update"
        self._payload = patch
        return self

    def delete(self) -> InMemoryQuery:
        self._op = "delete"
        return self

    def eq(self, col: str, val: Any) -> InMemoryQuery:
        self._filters.append(("eq", col, val))
        return self

    def in_(self, col: str, vals: list[Any]) -> InMemoryQuery:
        self._filters.append(("in", col, vals))
        return self

    def order(self, col: str, ascending: bool = True) -> InMemoryQuery:
        self._order_col = col
        self._order_desc = not ascending
        return self

    def limit(self, count: int) -> InMemoryQuery:
        self._limit_val = count
        return self

    def maybe_single(self) -> InMemoryQuery:
        self._single_mode = "maybe_single"
        return self

    def single(self) -> InMemoryQuery:
        self._single_mode = "single"
        return self

    def _matches(self, row: dict[str, Any]) -> bool:
        for kind, col, val in self._filters:
            if kind == "eq" and row.get(col) != val:
                return False
            if kind == "in" and row.get(col) not in val:
                return False
        return True

    def _with_defaults(self, row: dict[str, Any]) -> dict[str, Any]:
        merged = copy.deepcopy(_DEFAULTS.get(self._table, {}))
        merged.update(copy.deepcopy(row))
        return merged

    async def execute(self) -> Any:
        rows = _store.setdefault(self._table, [])

        if self._op == "select":
            matched = [r for r in rows if self._matches(r)]
            if self._order_col:
                matched.sort(key=lambda r: str(r.get(self._order_col) or ""), reverse=self._order_desc)
            if self._limit_val is not None:
                matched = matched[: self._limit_val]
            projected = [_project_row(r, self._columns) for r in matched]
            if self._single_mode == "maybe_single":
                return projected[0] if projected else None
            if self._single_mode == "single":
                if not projected:
                    raise RuntimeError(f"Row not found in {self._table}")
                return projected[0]
            return projected

        if self._op == "insert":
            items = self._payload if isinstance(self._payload, list) else [self._payload]
            inserted: list[dict[str, Any]] = []
            for raw in items:
                item = self._with_defaults(raw)
                rows.append(item)
                inserted.append(_project_row(item, self._columns))
            if not self._return_rows:
                return inserted
            if self._single_mode:
                return inserted[0] if inserted else None
            return inserted

        if self._op == "upsert":
            items = self._payload if isinstance(self._payload, list) else [self._payload]
            conflict_cols = [c.strip() for c in (self._on_conflict or "").split(",") if c.strip()]
            out: list[dict[str, Any]] = []
            for raw in items:
                existing_idx = None
                if conflict_cols:
                    for idx, cur in enumerate(rows):
                        if all(cur.get(c) == raw.get(c) for c in conflict_cols):
                            existing_idx = idx
                            break
                if existing_idx is not None:
                    if self._ignore_duplicates:
                        out.append(_project_row(rows[existing_idx], self._columns))
                    else:
                        updated = {**rows[existing_idx], **copy.deepcopy(raw)}
                        rows[existing_idx] = updated
                        out.append(_project_row(updated, self._columns))
                else:
                    created = self._with_defaults(raw)
                    rows.append(created)
                    out.append(_project_row(created, self._columns))
            if self._single_mode == "maybe_single":
                return out[0] if out else None
            if self._single_mode == "single":
                return out[0]
            return out

        if self._op == "update":
            updated_rows: list[dict[str, Any]] = []
            patch = copy.deepcopy(self._payload)
            for idx, cur in enumerate(rows):
                if self._matches(cur):
                    merged = {**cur, **patch}
                    rows[idx] = merged
                    updated_rows.append(_project_row(merged, self._columns))
            return updated_rows

        if self._op == "delete":
            kept: list[dict[str, Any]] = []
            deleted: list[dict[str, Any]] = []
            for cur in rows:
                if self._matches(cur):
                    deleted.append(cur)
                else:
                    kept.append(cur)
            _store[self._table] = kept
            return deleted

        return []


class SupabasePostgrestQuery:
    def __init__(self, table: str, url: str, key: str, access_token: str | None) -> None:
        self._table = table
        self._url = url
        self._key = key
        self._access_token = access_token
        self._op = "select"
        self._columns = "*"
        self._payload: Any = None
        self._on_conflict: str | None = None
        self._ignore_duplicates = False
        self._return_rows = False
        self._single_mode: str | None = None
        self._filters: list[tuple[str, str]] = []
        self._order_param: str | None = None
        self._limit_val: int | None = None

    def select(self, columns: str = "*") -> SupabasePostgrestQuery:
        if self._op in ("insert", "upsert", "update"):
            self._return_rows = True
            self._columns = columns
        else:
            self._op = "select"
            self._columns = columns
        return self

    def insert(self, payload: dict[str, Any] | list[dict[str, Any]]) -> SupabasePostgrestQuery:
        self._op = "insert"
        self._payload = payload
        return self

    def upsert(
        self,
        payload: dict[str, Any] | list[dict[str, Any]],
        on_conflict: str | None = None,
        ignore_duplicates: bool = False,
    ) -> SupabasePostgrestQuery:
        self._op = "upsert"
        self._payload = payload
        self._on_conflict = on_conflict
        self._ignore_duplicates = ignore_duplicates
        return self

    def update(self, patch: dict[str, Any]) -> SupabasePostgrestQuery:
        self._op = "update"
        self._payload = patch
        return self

    def delete(self) -> SupabasePostgrestQuery:
        self._op = "delete"
        return self

    def eq(self, col: str, val: Any) -> SupabasePostgrestQuery:
        self._filters.append((col, f"eq.{val}"))
        return self

    def in_(self, col: str, vals: list[Any]) -> SupabasePostgrestQuery:
        if not vals:
            self._filters.append((col, "in.(null)"))
        else:
            joined = ",".join(str(v) for v in vals)
            self._filters.append((col, f"in.({joined})"))
        return self

    def order(self, col: str, ascending: bool = True) -> SupabasePostgrestQuery:
        self._order_param = f"{col}.{'asc' if ascending else 'desc'}"
        return self

    def limit(self, count: int) -> SupabasePostgrestQuery:
        self._limit_val = count
        return self

    def maybe_single(self) -> SupabasePostgrestQuery:
        self._single_mode = "maybe_single"
        return self

    def single(self) -> SupabasePostgrestQuery:
        self._single_mode = "single"
        return self

    async def execute(self) -> Any:
        endpoint = f"{self._url}/rest/v1/{self._table}"
        params: list[tuple[str, str]] = []
        if self._op == "select" or self._return_rows:
            params.append(("select", self._columns.replace(" ", "")))
        for k, v in self._filters:
            params.append((k, v))
        if self._order_param:
            params.append(("order", self._order_param))
        if self._limit_val is not None:
            params.append(("limit", str(self._limit_val)))
        if self._op == "upsert" and self._on_conflict:
            params.append(("on_conflict", self._on_conflict))

        headers: dict[str, str] = {
            "apikey": self._key,
            "Content-Type": "application/json",
        }
        if self._access_token:
            headers["Authorization"] = f"Bearer {self._access_token}"

        prefer_parts: list[str] = []
        if self._op == "upsert":
            prefer_parts.append(
                "resolution=ignore-duplicates" if self._ignore_duplicates else "resolution=merge-duplicates"
            )
        if self._op in ("insert", "upsert", "update") and (self._return_rows or self._single_mode):
            prefer_parts.append("return=representation")
        elif self._op in ("insert", "upsert", "update", "delete"):
            prefer_parts.append("return=minimal")
        if prefer_parts:
            headers["Prefer"] = ",".join(prefer_parts)

        method = {
            "select": "GET",
            "insert": "POST",
            "upsert": "POST",
            "update": "PATCH",
            "delete": "DELETE",
        }[self._op]

        full_url = f"{endpoint}?{urlencode(params)}" if params else endpoint
        req_json = self._payload if self._op in ("insert", "upsert", "update") else None
        res: httpx.Response | None = None
        for attempt in range(2):
            client = _get_shared_http_client()
            try:
                res = await client.request(
                    method,
                    full_url,
                    headers=headers,
                    json=req_json,
                )
                break
            except (httpx.ConnectTimeout, httpx.ReadTimeout, httpx.RemoteProtocolError):
                if attempt == 1:
                    raise
                await asyncio.sleep(0.4)
        assert res is not None

        if res.status_code >= 400:
            raise RuntimeError(f"Database error ({res.status_code}): {res.text[:300]}")

        if not res.content:
            return None if self._single_mode else []

        data = res.json()
        if self._single_mode == "maybe_single":
            if isinstance(data, list):
                return data[0] if data else None
            return data
        if self._single_mode == "single":
            if isinstance(data, list):
                if not data:
                    raise RuntimeError(f"Row not found in {self._table}")
                return data[0]
            return data
        return data


def _parse_mem_vec(raw: Any) -> list[float] | None:
    if isinstance(raw, list):
        try:
            return [float(x) for x in raw]
        except Exception:
            return None
    if isinstance(raw, str) and raw.strip().startswith("["):
        inner = raw.strip()[1:-1].strip()
        if not inner:
            return []
        try:
            return [float(x) for x in inner.split(",")]
        except Exception:
            return None
    return None


def _mem_cosine(a: list[float] | None, b: list[float] | None) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = sum(x * x for x in a) ** 0.5
    nb = sum(y * y for y in b) ** 0.5
    if na * nb <= 1e-12:
        return 0.0
    return max(-1.0, min(1.0, dot / (na * nb)))


class KravenDbClient:
    def __init__(self, access_token: str | None = None) -> None:
        self._access_token = access_token
        self._in_memory = is_in_memory_test_db()
        if not self._in_memory:
            self._url, self._key = get_supabase_config()
        else:
            self._url, self._key = "", ""

    def table(self, name: str) -> InMemoryQuery | SupabasePostgrestQuery:
        if self._in_memory:
            return InMemoryQuery(name)
        return SupabasePostgrestQuery(name, self._url, self._key, self._access_token)

    async def rpc(self, fn_name: str, params: dict[str, Any] | None = None) -> Any:
        payload = params or {}
        if not self._in_memory:
            endpoint = f"{self._url}/rest/v1/rpc/{fn_name}"
            headers: dict[str, str] = {
                "apikey": self._key,
                "Content-Type": "application/json",
            }
            if self._access_token:
                headers["Authorization"] = f"Bearer {self._access_token}"
            res: httpx.Response | None = None
            for attempt in range(2):
                client = _get_shared_http_client()
                try:
                    res = await client.post(endpoint, headers=headers, json=payload)
                    break
                except (httpx.ConnectTimeout, httpx.ReadTimeout, httpx.RemoteProtocolError):
                    if attempt == 1:
                        raise
                    await asyncio.sleep(0.4)
            assert res is not None
            if res.status_code >= 400:
                raise RuntimeError(f"Database RPC error ({res.status_code}): {res.text[:300]}")
            return res.json() if res.content else []

        if fn_name == "match_kraven_internships_hybrid":
            q_text = str(payload.get("query_text") or "").strip().lower()
            q_terms = [t for t in q_text.replace(",", " ").split() if len(t) >= 2]
            q_vec = _parse_mem_vec(payload.get("query_embedding"))
            filter_type = payload.get("filter_type")
            match_count = int(payload.get("match_count") or 30)
            rrf_k = int(payload.get("rrf_k") or 60)

            rows = _store.get("kraven_internships", [])
            eligible = [r for r in rows if not filter_type or r.get("opportunity_type") == filter_type]

            fts_scored: list[tuple[str, float]] = []
            sem_scored: list[tuple[str, float]] = []
            for r in eligible:
                rid = str(r.get("id") or "")
                hay = " ".join(
                    [
                        str(r.get("title") or ""),
                        str(r.get("company") or ""),
                        str(r.get("location") or ""),
                        str(r.get("required_skills_json") or ""),
                        str(r.get("cleaned_description") or "")[:4000],
                    ]
                ).lower()
                if q_terms:
                    tf = sum(hay.count(term) for term in q_terms)
                    cov = sum(1 for term in q_terms if term in hay) / len(q_terms)
                    fts_val = cov + 0.1 * min(10, tf)
                    if cov > 0:
                        fts_scored.append((rid, fts_val))
                vec = _parse_mem_vec(r.get("embedding"))
                if q_vec and vec:
                    sem_scored.append((rid, _mem_cosine(vec, q_vec)))

            fts_scored.sort(key=lambda x: x[1], reverse=True)
            sem_scored.sort(key=lambda x: x[1], reverse=True)
            fts_rank = {rid: (idx + 1, score) for idx, (rid, score) in enumerate(fts_scored)}
            sem_rank = {rid: (idx + 1, score) for idx, (rid, score) in enumerate(sem_scored)}

            combined: list[dict[str, Any]] = []
            for rid in set(fts_rank) | set(sem_rank):
                f_entry = fts_rank.get(rid)
                s_entry = sem_rank.get(rid)
                rrf = (1.0 / (rrf_k + f_entry[0]) if f_entry else 0.0) + (
                    1.0 / (rrf_k + s_entry[0]) if s_entry else 0.0
                )
                combined.append(
                    {
                        "id": rid,
                        "fts_score": float(f_entry[1]) if f_entry else 0.0,
                        "vector_similarity": float(s_entry[1]) if s_entry else 0.0,
                        "rrf_score": float(rrf),
                    }
                )
            combined.sort(
                key=lambda x: (x["rrf_score"], x["vector_similarity"], x["fts_score"]),
                reverse=True,
            )
            return combined[:match_count]

        if fn_name == "match_kraven_profile_chunks":
            q_vec = _parse_mem_vec(payload.get("query_embedding"))
            match_count = int(payload.get("match_count") or 6)
            rows = _store.get("kraven_profile_chunks", [])
            scored: list[dict[str, Any]] = []
            for r in rows:
                vec = _parse_mem_vec(r.get("embedding"))
                sim = _mem_cosine(vec, q_vec) if (q_vec and vec) else 0.0
                scored.append(
                    {
                        "id": r.get("id"),
                        "source_id": r.get("source_id"),
                        "chunk_type": r.get("chunk_type"),
                        "title": r.get("title"),
                        "content": r.get("content"),
                        "similarity": float(sim),
                    }
                )
            scored.sort(key=lambda x: x["similarity"], reverse=True)
            return scored[:match_count]

        raise RuntimeError(f"Unsupported in-memory RPC: {fn_name}")


def get_db_client(access_token: str | None = None) -> KravenDbClient:
    return KravenDbClient(access_token=access_token)
