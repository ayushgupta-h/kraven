from __future__ import annotations

import asyncio
import json
import uuid
from datetime import datetime, timezone
from typing import Any

from app.ai.embeddings import (
    build_internship_embedding_text,
    build_profile_query_text,
    cosine_similarity,
    embed_and_store_internships,
    embed_texts,
    parse_pgvector,
)
from app.db.client import get_db_client
from app.discovery.service import execute_discovery_pipeline, map_internship_row, run_expiry_sweep
from app.matching.evaluator import evaluate_and_save_match, list_all_matches_for_user
from app.profile.profile_service import get_or_create_profile
from app.security.logger import log_event

_active_queue: set[str] = set()
_active_user_jobs: dict[tuple[str, str], str] = {}
_background_tasks: set[asyncio.Task[None]] = set()


def _map_job_row(row: dict[str, Any]) -> dict[str, Any]:
    parsed_result: Any = None
    raw_res = row.get("result_json")
    if isinstance(raw_res, str) and raw_res:
        try:
            parsed_result = json.loads(raw_res)
        except Exception:
            parsed_result = None
    return {
        "id": str(row["id"]),
        "userId": str(row["user_id"]),
        "type": str(row["type"]),
        "status": str(row["status"]),
        "progress": int(row["progress"]),
        "stageMessage": str(row["stage_message"]),
        "result": parsed_result,
        "error": str(row["error"]) if row.get("error") else None,
        "createdAt": str(row["created_at"]),
        "updatedAt": str(row["updated_at"]),
        "completedAt": str(row["completed_at"]) if row.get("completed_at") else None,
    }


async def _update_job(
    user_id: str,
    job_id: str,
    *,
    status: str | None = None,
    progress: int | None = None,
    stage_message: str | None = None,
    result: Any = ...,
    error: Any = ...,
    completed_at: Any = ...,
    access_token: str | None = None,
) -> None:
    db = get_db_client(access_token)
    patch: dict[str, Any] = {"updated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")}
    if status is not None:
        patch["status"] = status
    if progress is not None:
        patch["progress"] = progress
    if stage_message is not None:
        patch["stage_message"] = stage_message
    if result is not ...:
        patch["result_json"] = json.dumps(result)
    if error is not ...:
        patch["error"] = error
    if completed_at is not ...:
        patch["completed_at"] = completed_at
    await db.table("kraven_jobs").update(patch).eq("id", job_id).eq("user_id", user_id).execute()


async def _run_job(
    job_id: str,
    user_id: str,
    job_type: str,
    payload: Any,
    access_token: str | None = None,
) -> None:
    if job_id in _active_queue:
        return
    _active_queue.add(job_id)
    await _update_job(user_id, job_id, status="running", progress=5, stage_message="Starting job...", access_token=access_token)

    try:
        db = get_db_client(access_token)
        if job_type == "discovery_run":
            req = payload or {}
            noun = "jobs" if req.get("opportunityType") == "job" else "internships"

            async def on_prog(pct: int, msg: str) -> None:
                await _update_job(user_id, job_id, progress=min(80, pct), stage_message=msg, access_token=access_token)

            result = await execute_discovery_pipeline(user_id, req, on_progress=on_prog, access_token=access_token)
            new_ids = result.get("newIds") or []
            if new_ids:
                await _update_job(
                    user_id,
                    job_id,
                    progress=85,
                    stage_message=f"Saved {len(new_ids)} new {noun}! Scoring fit against your profile...",
                    access_token=access_token,
                )
                rows: list[dict[str, Any]] = []
                for start in range(0, len(new_ids), 40):
                    batch_ids = new_ids[start : start + 40]
                    part = (
                        await db.table("kraven_internships")
                        .select("*")
                        .eq("user_id", user_id)
                        .in_("id", batch_ids)
                        .execute()
                    ) or []
                    rows.extend(part)
                row_by_id = {str(r["id"]): r for r in rows}
                target_rows = [row_by_id[item_id] for item_id in new_ids if item_id in row_by_id][:40]
                profile = await get_or_create_profile(user_id, access_token)
                total_to_score = len(target_rows)
                sem = asyncio.Semaphore(3)
                scored_count = 0

                async def _score_one(idx: int, row: dict[str, Any]) -> None:
                    nonlocal scored_count
                    mapped = map_internship_row(row)
                    async with sem:
                        try:
                            if idx < 5:
                                await asyncio.wait_for(
                                    evaluate_and_save_match(
                                        user_id,
                                        mapped,
                                        use_ai=True,
                                        access_token=access_token,
                                        profile=profile,
                                    ),
                                    timeout=10.0,
                                )
                            else:
                                await evaluate_and_save_match(
                                    user_id,
                                    mapped,
                                    use_ai=False,
                                    access_token=access_token,
                                    profile=profile,
                                )
                        except Exception:
                            try:
                                await evaluate_and_save_match(
                                    user_id,
                                    mapped,
                                    use_ai=False,
                                    access_token=access_token,
                                    profile=profile,
                                )
                            except Exception:
                                pass
                    scored_count += 1
                    if scored_count % 8 == 0 or scored_count == total_to_score:
                        pct = min(99, 86 + int((scored_count / max(1, total_to_score)) * 13))
                        await _update_job(
                            user_id,
                            job_id,
                            progress=pct,
                            stage_message=f"Scored {scored_count} of {total_to_score} new {noun}...",
                            access_token=access_token,
                        )

                await asyncio.gather(*(_score_one(idx, r) for idx, r in enumerate(target_rows)))
            await _update_job(
                user_id,
                job_id,
                status="completed",
                progress=100,
                stage_message=f"Completed: {result['newAdded']} new {noun} discovered, {result['duplicatesSkipped']} duplicates removed.",
                result=result,
                completed_at=datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
                access_token=access_token,
            )

        elif job_type == "batch_match":
            p = payload or {}
            limit = int(p.get("limit") or 15)
            opp_type = p.get("opportunityType")
            noun_singular = "job" if opp_type == "job" else "internship"
            noun_plural = "jobs" if opp_type == "job" else "internships"

            q = db.table("kraven_internships").select("*").eq("user_id", user_id).eq("status", "active")
            if opp_type in ("job", "internship"):
                q = q.eq("opportunity_type", opp_type)
            active_rows, matches_map = await asyncio.gather(
                q.execute(),
                list_all_matches_for_user(user_id, access_token),
            )
            unscored = [r for r in (active_rows or []) if str(r["id"]) not in matches_map]
            if len(unscored) > limit:
                try:
                    profile = await get_or_create_profile(user_id, access_token)
                    q_text = build_profile_query_text(profile)
                    if q_text:
                        vecs, _ = await embed_texts(
                            [q_text],
                            task_type="RETRIEVAL_QUERY",
                            user_id=user_id,
                            access_token=access_token,
                        )
                        q_vec = vecs[0] if vecs else None
                        if q_vec:
                            unscored.sort(
                                key=lambda r: cosine_similarity(q_vec, parse_pgvector(r.get("embedding"))),
                                reverse=True,
                            )
                except Exception:
                    pass
            rows = unscored[:limit]
            scored = 0
            for row in rows:
                await evaluate_and_save_match(
                    user_id,
                    map_internship_row(row),
                    use_ai=(scored < 10),
                    access_token=access_token,
                )
                scored += 1
                pct = int((scored / max(1, len(rows))) * 100 + 0.5)
                await _update_job(
                    user_id,
                    job_id,
                    progress=pct,
                    stage_message=f"Evaluated {scored} of {len(rows)} {noun_plural}...",
                    access_token=access_token,
                )
            await _update_job(
                user_id,
                job_id,
                status="completed",
                progress=100,
                stage_message=f"Scored {scored} {noun_singular}(s) against your profile.",
                result={"scored": scored},
                completed_at=datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
                access_token=access_token,
            )

        elif job_type == "expiry_sweep":
            check_live = bool((payload or {}).get("checkLive"))
            await _update_job(
                user_id,
                job_id,
                progress=35,
                stage_message=(
                    "Checking deadlines and verifying live posting URLs..."
                    if check_live
                    else "Running deadline expiration sweep..."
                ),
                access_token=access_token,
            )
            result = await run_expiry_sweep(user_id, check_live, access_token)
            await _update_job(
                user_id,
                job_id,
                status="completed",
                progress=100,
                stage_message=(
                    f"Sweep complete: {result['expiredByDeadline'] + result['expiredByUrl']} expired, "
                    f"{result['unreachable']} unreachable."
                ),
                result=result,
                completed_at=datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
                access_token=access_token,
            )

        elif job_type == "backfill_embeddings":
            rows = (
                await db.table("kraven_internships")
                .select("id, user_id, title, company, opportunity_type, location, region, work_mode, domain_tags_json, required_skills_json, experience_level, cleaned_description, embedding")
                .eq("user_id", user_id)
                .execute()
            ) or []
            missing = [r for r in rows if not parse_pgvector(r.get("embedding"))]
            total_missing = len(missing)
            if total_missing == 0:
                await _update_job(
                    user_id,
                    job_id,
                    status="completed",
                    progress=100,
                    stage_message=f"All {len(rows)} postings already have pgvector embeddings.",
                    result={"embeddedCount": 0, "totalRows": len(rows), "provider": "cached"},
                    completed_at=datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
                    access_token=access_token,
                )
            else:
                embedded = 0
                provider_used = "local-semantic-hash-768"
                for start in range(0, total_missing, 25):
                    chunk = missing[start : start + 25]
                    res = await embed_and_store_internships(user_id, chunk, access_token=access_token)
                    embedded += int(res.get("embeddedCount") or 0)
                    provider_used = str(res.get("provider") or provider_used)
                    pct = min(98, max(10, int(((start + len(chunk)) / total_missing) * 95)))
                    await _update_job(
                        user_id,
                        job_id,
                        progress=pct,
                        stage_message=f"Indexed {embedded}/{total_missing} postings into pgvector ({provider_used})...",
                        access_token=access_token,
                    )
                await _update_job(
                    user_id,
                    job_id,
                    status="completed",
                    progress=100,
                    stage_message=f"Indexed {embedded} postings into pgvector ({provider_used}).",
                    result={"embeddedCount": embedded, "totalRows": len(rows), "provider": provider_used},
                    completed_at=datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
                    access_token=access_token,
                )
    except asyncio.CancelledError:
        await _update_job(
            user_id,
            job_id,
            status="failed",
            error="Server shut down while running background job.",
            stage_message="Failed: Server restarted during crawl — click Launch Live Discovery again.",
            completed_at=datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
            access_token=access_token,
        )
        raise
    except Exception as exc:
        msg = str(exc)
        await _update_job(
            user_id,
            job_id,
            status="failed",
            error=msg,
            stage_message=f"Failed: {msg}",
            completed_at=datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
            access_token=access_token,
        )
        log_event("error", "background_job_failed", {"jobId": job_id, "type": job_type, "error": msg})
    finally:
        _active_queue.discard(job_id)
        if _active_user_jobs.get((user_id, job_type)) == job_id:
            _active_user_jobs.pop((user_id, job_type), None)


async def enqueue_background_job(
    user_id: str,
    job_type: str,
    payload: Any,
    access_token: str | None = None,
) -> dict[str, Any]:
    existing_id = _active_user_jobs.get((user_id, job_type))
    if existing_id and existing_id in _active_queue:
        existing_job = await get_background_job(user_id, existing_id, access_token)
        if existing_job and existing_job.get("status") in ("queued", "running"):
            return existing_job

    job_id = str(uuid.uuid4())
    _active_user_jobs[(user_id, job_type)] = job_id
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    db = get_db_client(access_token)
    await db.table("kraven_jobs").insert(
        {
            "id": job_id,
            "user_id": user_id,
            "type": job_type,
            "status": "queued",
            "progress": 0,
            "stage_message": "Queued",
            "payload_json": json.dumps(payload if payload is not None else {}),
            "created_at": now,
            "updated_at": now,
        }
    ).execute()

    task = asyncio.create_task(_run_job(job_id, user_id, job_type, payload, access_token))
    _background_tasks.add(task)
    task.add_done_callback(_background_tasks.discard)

    job = await get_background_job(user_id, job_id, access_token)
    assert job is not None
    return job


async def _reconcile_orphaned_job(
    user_id: str,
    row: dict[str, Any],
    access_token: str | None = None,
) -> dict[str, Any]:
    job_id = str(row["id"])
    status = str(row.get("status") or "")
    if status not in ("queued", "running") or job_id in _active_queue:
        return row
    try:
        updated = datetime.fromisoformat(str(row.get("updated_at") or "").replace("Z", "+00:00"))
        age_sec = (datetime.now(timezone.utc) - updated).total_seconds()
    except Exception:
        age_sec = 999.0
    if age_sec < 12.0:
        return row

    msg = "Background worker restarted before finishing. Click Launch Live Discovery to re-run."
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    await _update_job(
        user_id,
        job_id,
        status="failed",
        error=msg,
        stage_message=f"Failed: {msg}",
        completed_at=now,
        access_token=access_token,
    )
    return {
        **row,
        "status": "failed",
        "error": msg,
        "stage_message": f"Failed: {msg}",
        "completed_at": now,
    }


async def get_background_job(
    user_id: str,
    job_id: str,
    access_token: str | None = None,
) -> dict[str, Any] | None:
    db = get_db_client(access_token)
    row = (
        await db.table("kraven_jobs")
        .select("*")
        .eq("id", job_id)
        .eq("user_id", user_id)
        .maybe_single()
        .execute()
    )
    if not row:
        return None
    row = await _reconcile_orphaned_job(user_id, row, access_token)
    return _map_job_row(row)


async def list_background_jobs(
    user_id: str,
    limit: int = 10,
    access_token: str | None = None,
) -> list[dict[str, Any]]:
    db = get_db_client(access_token)
    rows = (
        await db.table("kraven_jobs")
        .select("*")
        .eq("user_id", user_id)
        .order("created_at", ascending=False)
        .limit(limit)
        .execute()
    ) or []
    fixed = [await _reconcile_orphaned_job(user_id, r, access_token) for r in rows]
    return [_map_job_row(r) for r in fixed]
