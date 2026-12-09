from __future__ import annotations

import json
import os
import re
import time
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, TypeVar
from urllib.parse import quote

import httpx
from pydantic import BaseModel

from app.auth.crypto import decrypt_secret
from app.db.client import get_db_client
from app.security.logger import log_event, redact_secrets

TModel = TypeVar("TModel", bound=BaseModel)

DEFAULT_MODELS: dict[str, str] = {
    "groq": "qwen/qwen3.8-27b",
    "openrouter": "nvidia/nemotron-3.5-lightning:free",
    "gemini": "gemini-2.5-flash",
}

_OPENROUTER_FALLBACK_MODELS = [
    "baidu/ernie-5.5-flash-preview:free",
    "google/gemma-4-31b-it:free",
    "google/gemma-4-26b-a4b-it:free",
]

_GROQ_FALLBACK_MODELS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]


@dataclass
class ProviderCredentials:
    order: list[str]
    keys: dict[str, str]
    models: dict[str, str]
    firecrawlKey: str
    rerankerProvider: str = "auto"
    rerankerKey: str = ""


@dataclass
class AiFailoverAttempt:
    provider: str
    model: str
    error: str
    latencyMs: int


@dataclass
class AiCompletionResult:
    content: str
    provider: str
    model: str
    latencyMs: int
    failovers: list[AiFailoverAttempt] = field(default_factory=list)


def parse_provider_order(raw: str | None = None) -> list[str]:
    valid = ["groq", "openrouter", "gemini"]
    if not raw:
        return list(valid)
    parsed: list[str] = []
    for part in raw.split(","):
        token = part.strip().lower()
        if token in valid and token not in parsed:
            parsed.append(token)
    for p in valid:
        if p not in parsed:
            parsed.append(p)
    return parsed


def _safe_decrypt(enc: str | None) -> str:
    if not enc:
        return ""
    try:
        return decrypt_secret(enc)
    except Exception:
        return ""


async def get_effective_credentials(
    user_id: str | None = None,
    access_token: str | None = None,
) -> ProviderCredentials:
    row: dict[str, Any] | None = None
    if user_id:
        try:
            db = get_db_client(access_token)
            row = (
                await db.table("kraven_settings")
                .select(
                    "provider_order, encrypted_groq_key, encrypted_openrouter_key, encrypted_gemini_key, encrypted_firecrawl_key, groq_model, openrouter_model, gemini_model, reranker_provider, encrypted_reranker_key"
                )
                .eq("user_id", user_id)
                .maybe_single()
                .execute()
            )
        except Exception:
            row = None

    order = parse_provider_order((row or {}).get("provider_order") or os.getenv("AI_PROVIDER_ORDER"))
    keys = {
        "groq": _safe_decrypt((row or {}).get("encrypted_groq_key")) or os.getenv("GROQ_API_KEY", ""),
        "openrouter": _safe_decrypt((row or {}).get("encrypted_openrouter_key")) or os.getenv("OPENROUTER_API_KEY", ""),
        "gemini": _safe_decrypt((row or {}).get("encrypted_gemini_key")) or os.getenv("GEMINI_API_KEY", ""),
    }
    models = {
        "groq": (row or {}).get("groq_model") or DEFAULT_MODELS["groq"],
        "openrouter": (row or {}).get("openrouter_model") or DEFAULT_MODELS["openrouter"],
        "gemini": (row or {}).get("gemini_model") or DEFAULT_MODELS["gemini"],
    }
    firecrawl_key = _safe_decrypt((row or {}).get("encrypted_firecrawl_key")) or os.getenv("FIRECRAWL_API_KEY", "")
    reranker_provider = ((row or {}).get("reranker_provider") or os.getenv("RERANKER_PROVIDER") or "auto").strip().lower()
    reranker_key = (
        _safe_decrypt((row or {}).get("encrypted_reranker_key"))
        or os.getenv("JINA_API_KEY", "")
        or os.getenv("COHERE_API_KEY", "")
        or os.getenv("HF_API_KEY", "")
    )
    return ProviderCredentials(
        order=order,
        keys=keys,
        models=models,
        firecrawlKey=firecrawl_key,
        rerankerProvider=reranker_provider,
        rerankerKey=reranker_key,
    )


async def _record_ai_call_log(
    *,
    user_id: str | None,
    access_token: str | None,
    task_type: str,
    provider: str,
    model: str,
    status: str,
    latency_ms: int,
    fallback_from: str = "",
    error: str = "",
) -> None:
    if not user_id:
        return
    try:
        db = get_db_client(access_token)
        await db.table("kraven_ai_call_logs").insert(
            {
                "id": str(uuid.uuid4()),
                "user_id": user_id,
                "task_type": task_type,
                "provider": provider,
                "model": model,
                "status": status,
                "latency_ms": latency_ms,
                "fallback_from": fallback_from,
                "error": redact_secrets(error)[:500] if error else "",
                "created_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
            }
        ).execute()
    except Exception:
        pass


async def _call_openai_compatible(
    *,
    url: str,
    api_key: str,
    model: str,
    system_prompt: str,
    user_prompt: str,
    temperature: float,
    max_tokens: int,
    json_mode: bool = False,
    extra_headers: dict[str, str] | None = None,
) -> str:
    body: dict[str, Any] = {
        "model": model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    if json_mode:
        body["response_format"] = {"type": "json_object"}

    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {api_key}",
        **(extra_headers or {}),
    }
    async with httpx.AsyncClient(timeout=25.0) as client:
        res = await client.post(url, headers=headers, json=body)

    if res.status_code >= 400:
        raise RuntimeError(f"HTTP {res.status_code}: {redact_secrets(res.text)[:240]}")

    payload = res.json()
    content = (payload.get("choices") or [{}])[0].get("message", {}).get("content", "").strip()
    if not content:
        raise RuntimeError("Empty completion content returned")
    return content


async def _call_gemini(
    *,
    api_key: str,
    model: str,
    system_prompt: str,
    user_prompt: str,
    temperature: float,
    max_tokens: int,
    json_mode: bool = False,
) -> str:
    gen_config: dict[str, Any] = {
        "temperature": temperature,
        "maxOutputTokens": max_tokens,
    }
    if json_mode:
        gen_config["responseMimeType"] = "application/json"

    payload = {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
        "generationConfig": gen_config,
    }
    enc_model = quote(model, safe="")
    enc_key = quote(api_key, safe="")
    endpoints = [
        f"https://generativelanguage.googleapis.com/v1beta/models/{enc_model}:generateContent?key={enc_key}",
        f"https://aiplatform.googleapis.com/v1/publishers/google/models/{enc_model}:generateContent?key={enc_key}",
    ]

    last_error = "Gemini request failed"
    async with httpx.AsyncClient(timeout=25.0) as client:
        for endpoint in endpoints:
            try:
                res = await client.post(endpoint, json=payload)
                if res.status_code >= 400:
                    last_error = f"HTTP {res.status_code}: {redact_secrets(res.text)[:240]}"
                    continue
                data = res.json()
                parts = ((data.get("candidates") or [{}])[0].get("content") or {}).get("parts") or []
                text = "".join(str(p.get("text") or "") for p in parts).strip()
                if not text:
                    last_error = "Empty Gemini response"
                    continue
                return text
            except Exception as exc:
                last_error = str(exc)
    raise RuntimeError(last_error)


async def _execute_provider(
    provider: str,
    creds: ProviderCredentials,
    *,
    system_prompt: str,
    user_prompt: str,
    temperature: float,
    max_tokens: int,
    json_mode: bool,
) -> tuple[str, str]:
    api_key = creds.keys.get(provider, "")
    if not api_key:
        raise RuntimeError(f"No API key configured for {provider}")

    if provider == "groq":
        models = list(dict.fromkeys([creds.models["groq"], *_GROQ_FALLBACK_MODELS]))
        last_err: Exception = RuntimeError("Groq failed")
        for model in models:
            if not model:
                continue
            try:
                content = await _call_openai_compatible(
                    url="https://api.groq.com/openai/v1/chat/completions",
                    api_key=api_key,
                    model=model,
                    system_prompt=system_prompt,
                    user_prompt=user_prompt,
                    temperature=temperature,
                    max_tokens=max_tokens,
                    json_mode=json_mode,
                )
                return content, model
            except Exception as exc:
                last_err = exc
        raise last_err

    if provider == "openrouter":
        models = list(dict.fromkeys([creds.models["openrouter"], *_OPENROUTER_FALLBACK_MODELS]))
        last_err = RuntimeError("OpenRouter failed")
        for model in models:
            if not model:
                continue
            try:
                content = await _call_openai_compatible(
                    url="https://openrouter.ai/api/v1/chat/completions",
                    api_key=api_key,
                    model=model,
                    system_prompt=system_prompt,
                    user_prompt=user_prompt,
                    temperature=temperature,
                    max_tokens=max_tokens,
                    json_mode=json_mode and ("gemini" in model),
                    extra_headers={"HTTP-Referer": "http://localhost:3000", "X-Title": "InternOps"},
                )
                return content, model
            except Exception as exc:
                last_err = exc
        raise last_err

    content = await _call_gemini(
        api_key=api_key,
        model=creds.models["gemini"],
        system_prompt=system_prompt,
        user_prompt=user_prompt,
        temperature=temperature,
        max_tokens=max_tokens,
        json_mode=json_mode,
    )
    return content, creds.models["gemini"]


def extract_json_substring(raw: str) -> str:
    fenced = re.search(r"```(?:json)?\s*([\s\S]*?)```", raw, re.IGNORECASE)
    candidate = fenced.group(1).strip() if fenced else raw.strip()
    first_brace = candidate.find("{")
    first_bracket = candidate.find("[")
    if first_brace != -1 and first_bracket != -1:
        start = min(first_brace, first_bracket)
    else:
        start = max(first_brace, first_bracket)
    if start == -1:
        return candidate
    close_char = "}" if candidate[start] == "{" else "]"
    end = candidate.rfind(close_char)
    if end > start:
        return candidate[start : end + 1]
    return candidate[start:]


async def complete_text(
    *,
    task_type: str,
    system_prompt: str,
    user_prompt: str,
    user_id: str | None = None,
    access_token: str | None = None,
    temperature: float = 0.3,
    max_tokens: int = 2048,
) -> AiCompletionResult:
    creds = await get_effective_credentials(user_id, access_token)
    failovers: list[AiFailoverAttempt] = []

    for provider in creds.order:
        started = time.monotonic()
        try:
            content, model = await _execute_provider(
                provider,
                creds,
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                temperature=temperature,
                max_tokens=max_tokens,
                json_mode=False,
            )
            latency_ms = int((time.monotonic() - started) * 1000)
            fallback_from = failovers[0].provider if failovers else ""
            await _record_ai_call_log(
                user_id=user_id,
                access_token=access_token,
                task_type=task_type,
                provider=provider,
                model=model,
                status="success",
                latency_ms=latency_ms,
                fallback_from=fallback_from,
            )
            return AiCompletionResult(
                content=content,
                provider=provider,
                model=model,
                latencyMs=latency_ms,
                failovers=failovers,
            )
        except Exception as exc:
            latency_ms = int((time.monotonic() - started) * 1000)
            msg = redact_secrets(str(exc))
            model = creds.models[provider]
            failovers.append(AiFailoverAttempt(provider=provider, model=model, error=msg, latencyMs=latency_ms))
            await _record_ai_call_log(
                user_id=user_id,
                access_token=access_token,
                task_type=task_type,
                provider=provider,
                model=model,
                status="failed",
                latency_ms=latency_ms,
                error=msg,
            )
            log_event("warn", "ai_provider_failover", {"taskType": task_type, "provider": provider, "model": model, "error": msg})

    summary = " | ".join(f"{f.provider}: {f.error}" for f in failovers)
    raise RuntimeError(f"All configured AI providers failed ({summary})")


async def complete_json(
    *,
    task_type: str,
    system_prompt: str,
    user_prompt: str,
    schema: type[TModel],
    user_id: str | None = None,
    access_token: str | None = None,
    temperature: float = 0.2,
    max_tokens: int = 2048,
) -> tuple[TModel, str, str]:
    creds = await get_effective_credentials(user_id, access_token)
    failovers: list[AiFailoverAttempt] = []
    json_sys = (
        f"{system_prompt}\n\n"
        "Respond with ONLY valid JSON matching the requested schema. No markdown prose outside JSON."
    )

    for provider in creds.order:
        started = time.monotonic()
        try:
            content, model = await _execute_provider(
                provider,
                creds,
                system_prompt=json_sys,
                user_prompt=user_prompt,
                temperature=temperature,
                max_tokens=max_tokens,
                json_mode=True,
            )
            parsed_json = json.loads(extract_json_substring(content))
            validated = schema.model_validate(parsed_json)
            latency_ms = int((time.monotonic() - started) * 1000)
            await _record_ai_call_log(
                user_id=user_id,
                access_token=access_token,
                task_type=task_type,
                provider=provider,
                model=model,
                status="success",
                latency_ms=latency_ms,
                fallback_from=failovers[0].provider if failovers else "",
            )
            return validated, provider, model
        except Exception as exc:
            latency_ms = int((time.monotonic() - started) * 1000)
            msg = redact_secrets(str(exc))
            model = creds.models[provider]
            failovers.append(AiFailoverAttempt(provider=provider, model=model, error=msg, latencyMs=latency_ms))
            await _record_ai_call_log(
                user_id=user_id,
                access_token=access_token,
                task_type=task_type,
                provider=provider,
                model=model,
                status="failed",
                latency_ms=latency_ms,
                error=msg,
            )

    summary = " | ".join(f"{f.provider}: {f.error}" for f in failovers)
    raise RuntimeError(f"All AI providers failed JSON synthesis ({summary})")


async def test_all_providers(
    user_id: str | None = None,
    access_token: str | None = None,
) -> dict[str, list[dict[str, Any]]]:
    creds = await get_effective_credentials(user_id, access_token)
    results: list[dict[str, Any]] = []

    for provider in ("groq", "openrouter", "gemini"):
        started = time.monotonic()
        try:
            _, model = await _execute_provider(
                provider,
                creds,
                system_prompt="Reply with the exact word OK.",
                user_prompt="Ping",
                temperature=0.0,
                max_tokens=256,
                json_mode=False,
            )
            results.append(
                {
                    "provider": provider,
                    "ok": True,
                    "model": model,
                    "latencyMs": int((time.monotonic() - started) * 1000),
                }
            )
        except Exception as exc:
            results.append(
                {
                    "provider": provider,
                    "ok": False,
                    "model": creds.models[provider],
                    "latencyMs": int((time.monotonic() - started) * 1000),
                    "error": redact_secrets(str(exc)),
                }
            )

    fc_start = time.monotonic()
    try:
        if not creds.firecrawlKey:
            raise RuntimeError("No Firecrawl API key configured")
        async with httpx.AsyncClient(timeout=12.0) as client:
            res = await client.get(
                "https://api.firecrawl.dev/v2/team/credit-usage",
                headers={"Authorization": f"Bearer {creds.firecrawlKey}"},
            )
        if res.status_code >= 400:
            raise RuntimeError(f"HTTP {res.status_code}: {redact_secrets(res.text)[:180]}")
        results.append(
            {
                "provider": "firecrawl",
                "ok": True,
                "latencyMs": int((time.monotonic() - fc_start) * 1000),
            }
        )
    except Exception as exc:
        results.append(
            {
                "provider": "firecrawl",
                "ok": False,
                "latencyMs": int((time.monotonic() - fc_start) * 1000),
                "error": redact_secrets(str(exc)),
            }
        )

    return {"providers": results}
