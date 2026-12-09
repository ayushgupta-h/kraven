from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.ai.orchestrator import get_effective_credentials, parse_provider_order, test_all_providers
from app.auth.crypto import encrypt_secret
from app.auth.session import UserContext, get_current_user_context

router = APIRouter(prefix="/api/settings", tags=["settings"])


class UpdateSettingsBody(BaseModel):
    providerOrder: str | None = None
    groqModel: str | None = Field(default=None, min_length=2, max_length=100)
    openrouterModel: str | None = Field(default=None, min_length=2, max_length=100)
    geminiModel: str | None = Field(default=None, min_length=2, max_length=100)
    groqKey: str | None = None
    openrouterKey: str | None = None
    geminiKey: str | None = None
    firecrawlKey: str | None = None
    rerankerProvider: str | None = None
    rerankerKey: str | None = None


def _settings_payload(creds: Any) -> dict[str, Any]:
    return {
        "order": creds.order,
        "models": creds.models,
        "rerankerProvider": creds.rerankerProvider,
        "configured": {
            "groq": bool(creds.keys.get("groq")),
            "openrouter": bool(creds.keys.get("openrouter")),
            "gemini": bool(creds.keys.get("gemini")),
            "firecrawl": bool(creds.firecrawlKey),
            "reranker": bool(creds.rerankerKey),
        },
    }


@router.get("")
async def get_settings(ctx: UserContext = Depends(get_current_user_context)) -> dict[str, Any]:
    creds, logs = await asyncio.gather(
        get_effective_credentials(ctx.user.id, ctx.access_token),
        ctx.db.table("kraven_ai_call_logs")
        .select("id, task_type, provider, model, status, latency_ms, fallback_from, error, created_at")
        .eq("user_id", ctx.user.id)
        .order("created_at", ascending=False)
        .limit(20)
        .execute(),
    )
    return {"settings": _settings_payload(creds), "logs": logs or []}


@router.put("")
async def put_settings(
    body: UpdateSettingsBody,
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    existing = (
        await ctx.db.table("kraven_settings")
        .select("*")
        .eq("user_id", ctx.user.id)
        .maybe_single()
        .execute()
    ) or {}
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    order = (
        ",".join(parse_provider_order(body.providerOrder))
        if body.providerOrder
        else (existing.get("provider_order") or "groq,openrouter,gemini")
    )

    def resolve_enc(incoming: str | None, old_val: str) -> str:
        if incoming is None:
            return old_val
        cleaned = incoming.strip()
        return encrypt_secret(cleaned) if cleaned else ""

    await (
        ctx.db.table("kraven_settings")
        .upsert(
            {
                "user_id": ctx.user.id,
                "provider_order": order,
                "groq_model": body.groqModel or existing.get("groq_model") or "qwen/qwen3.8-27b",
                "openrouter_model": (
                    body.openrouterModel
                    or existing.get("openrouter_model")
                    or "nvidia/nemotron-3.5-lightning:free"
                ),
                "gemini_model": body.geminiModel or existing.get("gemini_model") or "gemini-2.5-flash",
                "encrypted_groq_key": resolve_enc(body.groqKey, existing.get("encrypted_groq_key") or ""),
                "encrypted_openrouter_key": resolve_enc(
                    body.openrouterKey, existing.get("encrypted_openrouter_key") or ""
                ),
                "encrypted_gemini_key": resolve_enc(body.geminiKey, existing.get("encrypted_gemini_key") or ""),
                "encrypted_firecrawl_key": resolve_enc(
                    body.firecrawlKey, existing.get("encrypted_firecrawl_key") or ""
                ),
                "reranker_provider": (
                    body.rerankerProvider.strip().lower()
                    if body.rerankerProvider
                    else (existing.get("reranker_provider") or "auto")
                ),
                "encrypted_reranker_key": resolve_enc(
                    body.rerankerKey, existing.get("encrypted_reranker_key") or ""
                ),
                "updated_at": now,
            },
            on_conflict="user_id",
        )
        .execute()
    )
    creds = await get_effective_credentials(ctx.user.id, ctx.access_token)
    return {"settings": _settings_payload(creds)}


@router.post("/test-providers")
async def test_providers(ctx: UserContext = Depends(get_current_user_context)) -> dict[str, Any]:
    return await test_all_providers(ctx.user.id, ctx.access_token)
