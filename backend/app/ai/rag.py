from __future__ import annotations

import hashlib
import re
from datetime import datetime, timezone
from typing import Any

from app.ai.embeddings import embed_texts, format_pgvector
from app.db.client import get_db_client


def _chunk_id(user_id: str, source_id: str, content: str) -> str:
    digest = hashlib.sha256(f"{user_id}:{source_id}:{content[:120]}".encode("utf-8")).hexdigest()[:16]
    return f"chk-{source_id.lower()}-{digest}"


def build_profile_chunks(profile: dict[str, Any]) -> list[dict[str, Any]]:
    chunks: list[dict[str, Any]] = []

    for idx, proj in enumerate(profile.get("projects") or [], start=1):
        name = str(proj.get("name") or f"Project {idx}").strip()
        desc = str(proj.get("description") or "").strip()
        stack = ", ".join(str(s) for s in (proj.get("techStack") or []) if s)
        url = str(proj.get("url") or "").strip()
        body = f"Project: {name}"
        if stack:
            body += f" | Stack: {stack}"
        if desc:
            body += f" | Details: {desc}"
        if url:
            body += f" | URL: {url}"
        if body.strip():
            chunks.append(
                {
                    "sourceId": f"P{idx}",
                    "chunkType": "project",
                    "title": name,
                    "content": body.strip(),
                }
            )

    for idx, exp in enumerate(profile.get("experience") or [], start=1):
        title = str(exp.get("title") or "Role").strip()
        company = str(exp.get("company") or "").strip()
        duration = str(exp.get("duration") or "").strip()
        highlights = "; ".join(str(h) for h in (exp.get("highlights") or []) if h)
        body = f"Experience: {title}"
        if company:
            body += f" at {company}"
        if duration:
            body += f" ({duration})"
        if highlights:
            body += f" | Highlights: {highlights}"
        if body.strip():
            chunks.append(
                {
                    "sourceId": f"E{idx}",
                    "chunkType": "experience",
                    "title": f"{title} — {company}".strip(" —"),
                    "content": body.strip(),
                }
            )

    ed_items = profile.get("education") or []
    if ed_items:
        for idx, ed in enumerate(ed_items, start=1):
            deg = str(ed.get("degree") or "").strip()
            inst = str(ed.get("institution") or "").strip()
            major = str(ed.get("major") or "").strip()
            years = f"{ed.get('startYear') or ''}-{ed.get('endYear') or ''}".strip("-")
            gpa = str(ed.get("gpa") or "").strip()
            body = f"Education: {deg} {major} at {inst}".strip()
            if years:
                body += f" ({years})"
            if gpa:
                body += f" | GPA: {gpa}"
            chunks.append(
                {
                    "sourceId": f"ED{idx}",
                    "chunkType": "education",
                    "title": f"{deg} {major}".strip() or "Education",
                    "content": body,
                }
            )
    elif profile.get("degree") or profile.get("institution") or profile.get("major"):
        deg = str(profile.get("degree") or "").strip()
        inst = str(profile.get("institution") or "").strip()
        major = str(profile.get("major") or "").strip()
        grad = str(profile.get("graduationDate") or "").strip()
        gpa = str(profile.get("gpa") or "").strip()
        body = f"Education: {deg} {major} at {inst}".strip()
        if grad:
            body += f" | Expected Graduation: {grad}"
        if gpa:
            body += f" | GPA: {gpa}"
        chunks.append(
            {
                "sourceId": "ED1",
                "chunkType": "education",
                "title": f"{deg} {major}".strip() or "Education",
                "content": body,
            }
        )

    skills = [str(s) for s in (profile.get("skills") or []) if s]
    langs = [
        f"{l.get('language', '')} ({l.get('level', '')})".strip()
        for l in (profile.get("languages") or [])
        if l.get("language")
    ]
    if skills or langs:
        body = ""
        if skills:
            body += f"Verified Technical Skills: {', '.join(skills)}"
        if langs:
            body += (" | " if body else "") + f"Languages: {', '.join(langs)}"
        chunks.append(
            {
                "sourceId": "S1",
                "chunkType": "skills",
                "title": "Verified Skills & Languages",
                "content": body,
            }
        )

    raw_resume = str(profile.get("resumeRawText") or "").strip()
    if raw_resume:
        paras = [p.strip() for p in re.split(r"\n\s*\n", raw_resume) if len(p.strip()) >= 25]
        if not paras:
            paras = [raw_resume[i : i + 450].strip() for i in range(0, min(len(raw_resume), 2250), 450)]
        for idx, para in enumerate(paras[:6], start=1):
            chunks.append(
                {
                    "sourceId": f"R{idx}",
                    "chunkType": "resume_excerpt",
                    "title": f"Resume Excerpt {idx}",
                    "content": para[:600],
                }
            )

    return chunks


async def index_profile_chunks(
    user_id: str,
    profile: dict[str, Any],
    *,
    access_token: str | None = None,
) -> list[dict[str, Any]]:
    chunks = build_profile_chunks(profile)
    db = get_db_client(access_token)
    await db.table("kraven_profile_chunks").delete().eq("user_id", user_id).execute()
    if not chunks:
        return []

    texts = [c["content"] for c in chunks]
    vectors, _ = await embed_texts(
        texts,
        task_type="RETRIEVAL_DOCUMENT",
        user_id=user_id,
        access_token=access_token,
    )
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    rows = []
    for chunk, vec in zip(chunks, vectors):
        cid = _chunk_id(user_id, chunk["sourceId"], chunk["content"])
        rows.append(
            {
                "id": cid,
                "user_id": user_id,
                "source_id": chunk["sourceId"],
                "chunk_type": chunk["chunkType"],
                "title": chunk["title"],
                "content": chunk["content"],
                "embedding": format_pgvector(vec),
                "updated_at": now,
            }
        )

    await db.table("kraven_profile_chunks").insert(rows).execute()
    return [
        {
            "id": r["id"],
            "sourceId": r["source_id"],
            "chunkType": r["chunk_type"],
            "title": r["title"],
            "content": r["content"],
            "similarity": 1.0,
        }
        for r in rows
    ]


async def retrieve_profile_evidence(
    user_id: str,
    query_text: str,
    *,
    profile: dict[str, Any],
    top_k: int = 6,
    access_token: str | None = None,
) -> list[dict[str, Any]]:
    db = get_db_client(access_token)
    existing = (
        await db.table("kraven_profile_chunks")
        .select("id")
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    if not existing:
        await index_profile_chunks(user_id, profile, access_token=access_token)

    q_vecs, _ = await embed_texts(
        [query_text or build_profile_chunk_fallback_query(profile)],
        task_type="RETRIEVAL_QUERY",
        user_id=user_id,
        access_token=access_token,
    )
    if not q_vecs:
        return []

    try:
        rows = (
            await db.rpc(
                "match_kraven_profile_chunks",
                {
                    "query_embedding": format_pgvector(q_vecs[0]),
                    "match_count": top_k,
                },
            )
        ) or []
    except Exception:
        rows = []

    out = [
        {
            "id": str(r.get("id") or ""),
            "sourceId": str(r.get("source_id") or ""),
            "chunkType": str(r.get("chunk_type") or ""),
            "title": str(r.get("title") or ""),
            "content": str(r.get("content") or ""),
            "similarity": round(float(r.get("similarity") or 0.0), 4),
        }
        for r in rows
    ]
    if not out:
        out = [
            {**c, "id": _chunk_id(user_id, c["sourceId"], c["content"]), "similarity": 0.5}
            for c in build_profile_chunks(profile)[:top_k]
        ]
    return out


def build_profile_chunk_fallback_query(profile: dict[str, Any]) -> str:
    return " ".join([*(profile.get("skills") or []), *(profile.get("targetDomains") or [])]) or "software engineering"
