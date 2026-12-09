from __future__ import annotations

import asyncio
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from app.ai.embeddings import (
    build_internship_embedding_text,
    build_profile_query_text,
    cosine_similarity,
    deterministic_embed_text,
    embed_texts,
    format_pgvector,
    parse_pgvector,
)
from app.ai.reranker import rerank_documents
from app.auth.session import UserContext, get_current_user_context
from app.discovery.classifier import expand_city_terms, extract_known_cities, matches_city_filter
from app.discovery.service import map_internship_row
from app.jobs.worker import enqueue_background_job
from app.matching.evaluator import get_match_for_internship, list_all_matches_for_user
from app.profile.profile_service import get_or_create_profile
from app.tracker.excel_export import export_selected_internships_excel

router = APIRouter(prefix="/api/internships", tags=["internships"])


class SweepBody(BaseModel):
    checkLive: bool = False


class ExportXlsxBody(BaseModel):
    internshipIds: list[str] = Field(default_factory=list, max_length=1000)


@router.get("")
async def list_internships(
    q: str = Query(default=""),
    domain: str = Query(default=""),
    region: str = Query(default=""),
    city: str = Query(default=""),
    workMode: str = Query(default=""),
    paid: str = Query(default=""),
    minStipend: str = Query(default="0"),
    duration: str = Query(default=""),
    skill: str = Query(default=""),
    experienceLevel: str = Query(default=""),
    deadlineBefore: str = Query(default=""),
    eligibility: str = Query(default=""),
    acceptingOnly: str = Query(default="false"),
    status: str = Query(default=""),
    sort: str = Query(default="score"),
    type: str | None = Query(default=None),
    searchMode: str = Query(default="keyword"),
    rerank: str = Query(default="true"),
    useProfile: str = Query(default="false"),
    deepRerank: str = Query(default="false"),
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    q_low = q.strip().lower()
    dur_low = duration.strip().lower()
    skill_low = skill.strip().lower()
    hybrid_mode = searchMode.strip().lower() == "hybrid"
    should_rerank = rerank.strip().lower() != "false"
    use_profile_bool = useProfile.strip().lower() == "true"
    deep_rerank_bool = deepRerank.strip().lower() == "true"
    try:
        min_stipend_val = float(minStipend or "0") or 0.0
    except ValueError:
        min_stipend_val = 0.0
    accepting_bool = acceptingOnly == "true"

    db_q = ctx.db.table("kraven_internships").select("*").eq("user_id", ctx.user.id)
    if type in ("internship", "job"):
        db_q = db_q.eq("opportunity_type", type)

    raw_rows, matches, tracked_rows = await asyncio.gather(
        db_q.order("discovered_at", ascending=False).execute(),
        list_all_matches_for_user(ctx.user.id, ctx.access_token),
        ctx.db.table("kraven_applications").select("internship_id, status").eq("user_id", ctx.user.id).execute(),
    )

    tracked_map = {str(t["internship_id"]): str(t["status"]) for t in (tracked_rows or [])}
    items = []
    embedded_count = 0
    row_vectors: dict[str, list[float]] = {}
    for r in raw_rows or []:
        mapped = map_internship_row(r)
        mapped["match"] = matches.get(mapped["id"])
        mapped["applicationStatus"] = tracked_map.get(mapped["id"])
        vec = parse_pgvector(r.get("embedding"))
        if vec:
            embedded_count += 1
            row_vectors[mapped["id"]] = vec
        items.append(mapped)

    unfiltered_total = len(items)
    available_cities = extract_known_cities(items)
    q_terms = expand_city_terms(q_low) if q_low else []

    hybrid_query = q.strip()
    if hybrid_mode and use_profile_bool and not hybrid_query:
        try:
            profile = await get_or_create_profile(ctx.user.id, ctx.access_token)
            hybrid_query = build_profile_query_text(profile)
        except Exception:
            hybrid_query = ""
    elif hybrid_mode and use_profile_bool and hybrid_query:
        try:
            profile = await get_or_create_profile(ctx.user.id, ctx.access_token)
            prof_ctx = build_profile_query_text(profile)
            if prof_ctx:
                hybrid_query = f"{hybrid_query}\n{prof_ctx[:600]}"
        except Exception:
            pass

    retrieval_map: dict[str, dict[str, Any]] = {}
    reranker_used = "none"
    if hybrid_mode and hybrid_query:
        q_vecs, embed_provider = await embed_texts(
            [hybrid_query],
            task_type="RETRIEVAL_QUERY",
            user_id=ctx.user.id,
            access_token=ctx.access_token,
        )
        q_vec = q_vecs[0] if q_vecs else []
        rpc_rows: list[dict[str, Any]] = []
        if q_vec:
            try:
                rpc_rows = (
                    await ctx.db.rpc(
                        "match_kraven_internships_hybrid",
                        {
                            "query_text": hybrid_query[:400],
                            "query_embedding": format_pgvector(q_vec),
                            "filter_type": type if type in ("internship", "job") else None,
                            "match_count": 40,
                            "rrf_k": 60,
                        },
                    )
                ) or []
            except Exception:
                rpc_rows = []

        for row in rpc_rows:
            rid = str(row.get("id") or "")
            if rid:
                retrieval_map[rid] = {
                    "ftsScore": round(float(row.get("fts_score") or 0.0), 4),
                    "vectorSimilarity": round(float(row.get("vector_similarity") or 0.0), 4),
                    "rrfScore": round(float(row.get("rrf_score") or 0.0), 5),
                    "rerankScore": round(float(row.get("vector_similarity") or 0.0), 4),
                    "provider": embed_provider,
                }

        # Fallback similarity on rows without stored embeddings yet so hybrid works before backfill
        if q_vec and len(retrieval_map) < 15:
            local_q_vec = deterministic_embed_text(hybrid_query)
            extra_scored: list[tuple[str, float]] = []
            for item in items:
                iid = item["id"]
                if iid in retrieval_map:
                    continue
                doc_vec = row_vectors.get(iid)
                if doc_vec and len(doc_vec) == len(q_vec):
                    sim = cosine_similarity(q_vec, doc_vec)
                else:
                    sim = cosine_similarity(local_q_vec, deterministic_embed_text(build_internship_embedding_text(item)))
                if sim > 0.08:
                    extra_scored.append((iid, sim))
            extra_scored.sort(key=lambda x: x[1], reverse=True)
            for rank_idx, (iid, sim) in enumerate(extra_scored[:25], start=1):
                retrieval_map[iid] = {
                    "ftsScore": 0.0,
                    "vectorSimilarity": round(float(sim), 4),
                    "rrfScore": round(1.0 / (60 + rank_idx), 5),
                    "rerankScore": round(float(sim), 4),
                    "provider": "hybrid-local-fallback",
                }

    filtered = []
    for item in items:
        iid = item["id"]
        if iid in retrieval_map:
            item["retrieval"] = retrieval_map[iid]

        if q_low:
            hay = f"{item['title']} {item['company']} {item['location']} {' '.join(item['requiredSkills'])} {item['cleanedDescription'][:1000]}".lower()
            keyword_hit = q_low in hay or any(
                matches_city_filter(item["location"], item["title"], term) for term in q_terms
            )
            if hybrid_mode and retrieval_map:
                ret = retrieval_map.get(iid)
                if not keyword_hit and (not ret or (ret["vectorSimilarity"] < 0.14 and ret["rrfScore"] <= 0.0)):
                    continue
            elif not keyword_hit:
                continue
        if domain and not any(d.lower() == domain.lower() for d in item["domainTags"]):
            continue
        if region and item["region"].lower() != region.lower():
            if not (region.lower() == "remote" and item["workMode"] == "remote"):
                continue
        if city and not matches_city_filter(item["location"], item["title"], city):
            continue
        if workMode and item["workMode"] != workMode:
            continue
        if paid and item["isPaid"] != paid:
            continue
        if min_stipend_val > 0:
            val = item["stipendMax"] if item["stipendMax"] is not None else (item["stipendMin"] or 0)
            if val < min_stipend_val:
                continue
        if dur_low and dur_low not in item["duration"].lower():
            continue
        if skill_low:
            has_skill = any(skill_low in s.lower() for s in item["requiredSkills"]) or (
                skill_low in item["cleanedDescription"].lower()
            )
            if not has_skill:
                continue
        if experienceLevel and experienceLevel.lower() not in item["experienceLevel"].lower():
            continue
        if deadlineBefore:
            if not item["deadline"] or item["deadline"] > deadlineBefore:
                continue
        if eligibility:
            gate = (item["match"] or {}).get("eligibilityGate") or "UNSCORED"
            if gate != eligibility:
                continue
        if accepting_bool and (not item["isAcceptingApplications"] or item["status"] != "active"):
            continue
        if status and item["status"] != status:
            continue
        filtered.append(item)

    if hybrid_mode and hybrid_query and filtered:
        # Sort candidate slice by RRF first, then run Stage-2 Cross-Encoder reranking on top 25
        filtered.sort(
            key=lambda x: (
                float((x.get("retrieval") or {}).get("rrfScore", 0.0)),
                float((x.get("retrieval") or {}).get("vectorSimilarity", 0.0)),
            ),
            reverse=True,
        )
        if should_rerank:
            candidates = [
                {
                    "id": item["id"],
                    "title": item["title"],
                    "skills": item["requiredSkills"],
                    "text": build_internship_embedding_text(item),
                    "rrfScore": (item.get("retrieval") or {}).get("rrfScore", 0.0),
                    "vectorSimilarity": (item.get("retrieval") or {}).get("vectorSimilarity", 0.0),
                }
                for item in filtered[:25]
            ]
            reranked, reranker_used = await rerank_documents(
                hybrid_query,
                candidates,
                top_k=len(candidates),
                user_id=ctx.user.id,
                access_token=ctx.access_token,
                allow_llm_fallback=deep_rerank_bool,
            )
            rerank_by_id = {r["id"]: r for r in reranked}
            for item in filtered:
                if item["id"] in rerank_by_id:
                    rr = rerank_by_id[item["id"]]
                    existing_ret = item.get("retrieval") or {"ftsScore": 0.0, "vectorSimilarity": 0.0, "rrfScore": 0.0}
                    item["retrieval"] = {
                        **existing_ret,
                        "rerankScore": rr["rerankScore"],
                        "provider": rr["rerankerProvider"],
                    }

    if sort == "relevance" or (hybrid_mode and hybrid_query and sort == "score"):
        filtered.sort(
            key=lambda x: (
                float((x.get("retrieval") or {}).get("rerankScore", -1.0)),
                float((x.get("retrieval") or {}).get("rrfScore", -1.0)),
                (x["match"] or {}).get("overallScore", -1),
            ),
            reverse=True,
        )
    elif sort == "score":
        filtered.sort(key=lambda x: (x["match"] or {}).get("overallScore", -1), reverse=True)
    elif sort == "deadline":
        filtered.sort(key=lambda x: x["deadline"] or "9999-12-31")
    elif sort == "stipend":
        filtered.sort(
            key=lambda x: x["stipendMax"] if x["stipendMax"] is not None else (x["stipendMin"] or 0),
            reverse=True,
        )
    else:
        filtered.sort(key=lambda x: x["discoveredAt"], reverse=True)

    return {
        "internships": filtered,
        "total": len(filtered),
        "unfilteredTotal": unfiltered_total,
        "availableCities": available_cities,
        "searchMeta": {
            "mode": "hybrid" if hybrid_mode else "keyword",
            "reranker": reranker_used,
            "embeddedCount": embedded_count,
            "totalCount": unfiltered_total,
        },
    }


@router.post("/backfill-embeddings", status_code=202)
async def trigger_backfill_embeddings(
    ctx: UserContext = Depends(get_current_user_context),
) -> JSONResponse:
    job = await enqueue_background_job(
        ctx.user.id,
        "backfill_embeddings",
        {},
        ctx.access_token,
    )
    return JSONResponse({"job": job}, status_code=202)


@router.post("/sweep", status_code=202)
async def trigger_sweep(
    body: SweepBody | None = None,
    ctx: UserContext = Depends(get_current_user_context),
) -> JSONResponse:
    job = await enqueue_background_job(
        ctx.user.id,
        "expiry_sweep",
        {"checkLive": bool(body.checkLive) if body else False},
        ctx.access_token,
    )
    return JSONResponse({"job": job}, status_code=202)


@router.post("/export-xlsx")
async def export_xlsx(
    body: ExportXlsxBody,
    ctx: UserContext = Depends(get_current_user_context),
) -> Response:
    buf = await export_selected_internships_excel(ctx.user.id, body.internshipIds, ctx.access_token)
    return Response(
        content=buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="internops-opportunities.xlsx"'},
    )


@router.get("/{internship_id}")
async def get_internship(
    internship_id: str,
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    row = (
        await ctx.db.table("kraven_internships")
        .select("*")
        .eq("id", internship_id)
        .eq("user_id", ctx.user.id)
        .maybe_single()
        .execute()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Internship not found")

    internship = map_internship_row(row)
    match, application = await asyncio.gather(
        get_match_for_internship(ctx.user.id, internship_id, ctx.access_token),
        ctx.db.table("kraven_applications")
        .select("*")
        .eq("user_id", ctx.user.id)
        .eq("internship_id", internship_id)
        .maybe_single()
        .execute(),
    )
    return {"internship": internship, "match": match, "application": application}


@router.delete("/{internship_id}")
async def delete_internship(
    internship_id: str,
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, bool]:
    await ctx.db.table("kraven_internships").delete().eq("id", internship_id).eq("user_id", ctx.user.id).execute()
    return {"ok": True}
