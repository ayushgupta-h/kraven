from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

import httpx
from fastapi import Header, HTTPException, Request, status

from app.config import get_supabase_config, is_in_memory_test_db
from app.db.client import KravenDbClient, get_db_client


@dataclass
class AuthUser:
    id: str
    email: str
    name: str
    createdAt: str


@dataclass
class UserContext:
    user: AuthUser
    db: KravenDbClient
    access_token: str | None = None


class UnauthorizedError(Exception):
    pass


def map_supabase_auth_user(user: dict[str, Any]) -> AuthUser:
    email = str(user.get("email") or "")
    meta = user.get("user_metadata") or {}
    full_name = meta.get("full_name") if isinstance(meta.get("full_name"), str) else ""
    meta_name = meta.get("name") if isinstance(meta.get("name"), str) else ""
    raw_name = full_name.strip() or meta_name.strip()
    fallback_name = email.split("@")[0] if "@" in email else "Student"
    return AuthUser(
        id=str(user.get("id") or ""),
        email=email,
        name=raw_name or fallback_name,
        createdAt=str(user.get("created_at") or datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")),
    )


async def ensure_user_workspace_defaults(db: KravenDbClient, user_id: str) -> None:
    import json

    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    await (
        db.table("kraven_settings")
        .upsert({"user_id": user_id, "updated_at": now}, on_conflict="user_id", ignore_duplicates=True)
        .execute()
    )
    await (
        db.table("kraven_profiles")
        .upsert(
            {
                "user_id": user_id,
                "updated_at": now,
                "target_domains_json": json.dumps(
                    ["AI/ML Engineering", "Generative AI", "Software Development"]
                ),
                "target_regions_json": json.dumps(["India", "Remote"]),
                "preferred_work_modes_json": json.dumps(["remote", "hybrid", "onsite"]),
                "languages_json": json.dumps([{"language": "English", "level": "Professional"}]),
            },
            on_conflict="user_id",
            ignore_duplicates=True,
        )
        .execute()
    )


def extract_bearer_token(request: Request, authorization: str | None = None) -> str | None:
    auth_header = authorization or request.headers.get("authorization") or ""
    if auth_header.lower().startswith("bearer "):
        token = auth_header[7:].strip()
        if token:
            return token
    cookie_token = request.cookies.get("kraven_access_token")
    if cookie_token:
        return cookie_token.strip()
    return None


async def verify_supabase_token(access_token: str) -> AuthUser | None:
    if is_in_memory_test_db() or not access_token:
        return None
    url, key = get_supabase_config()
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            res = await client.get(
                f"{url}/auth/v1/user",
                headers={"apikey": key, "Authorization": f"Bearer {access_token}"},
            )
        if res.status_code != 200:
            return None
        data = res.json()
        if not isinstance(data, dict) or not data.get("id"):
            return None
        return map_supabase_auth_user(data)
    except Exception:
        return None


async def get_current_user_context(
    request: Request, authorization: str | None = Header(default=None)
) -> UserContext:
    token = extract_bearer_token(request, authorization)
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    user = await verify_supabase_token(token)
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    return UserContext(user=user, db=get_db_client(token), access_token=token)
