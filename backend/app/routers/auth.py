from __future__ import annotations

import re
from typing import Any

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from app.auth.session import (
    UserContext,
    ensure_user_workspace_defaults,
    extract_bearer_token,
    get_current_user_context,
    map_supabase_auth_user,
    verify_supabase_token,
)
from app.config import get_supabase_config
from app.db.client import get_db_client
from app.security.rate_limiter import check_rate_limit

router = APIRouter(prefix="/api/auth", tags=["auth"])


class RegisterBody(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: str = Field(min_length=3, max_length=200)
    password: str = Field(min_length=8, max_length=128)
    redirectTo: str | None = None


class LoginBody(BaseModel):
    email: str = Field(min_length=3, max_length=200)
    password: str = Field(min_length=1, max_length=200)


def _normalize_email(raw: str) -> str:
    cleaned = raw.strip().lower()
    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", cleaned):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Valid email required")
    return cleaned


@router.post("/register", status_code=201)
async def register(body: RegisterBody, request: Request) -> JSONResponse:
    ip = request.headers.get("x-forwarded-for") or (request.client.host if request.client else "local")
    rl = check_rate_limit(f"auth:register:{ip}", 15, 10 * 60 * 1000)
    if not rl.allowed:
        return JSONResponse({"error": "Too many registration attempts. Please try again later."}, status_code=429)

    name = body.name.strip()
    if len(name) < 2:
        return JSONResponse({"error": "Name must be at least 2 characters"}, status_code=400)
    email = _normalize_email(body.email)

    supabase_url, supabase_key = get_supabase_config()
    origin = body.redirectTo or (request.headers.get("origin") or str(request.base_url)).rstrip("/")
    callback_url = origin if origin.endswith("/auth/callback") else f"{origin}/auth/callback"

    async with httpx.AsyncClient(timeout=15.0) as client:
        res = await client.post(
            f"{supabase_url}/auth/v1/signup",
            headers={"apikey": supabase_key, "Content-Type": "application/json"},
            json={
                "email": email,
                "password": body.password,
                "data": {"name": name},
                "gotrue_meta_security": {},
            },
            params={"redirect_to": callback_url},
        )

    payload: dict[str, Any] = res.json() if res.content else {}
    if res.status_code >= 400:
        msg = str(payload.get("msg") or payload.get("error_description") or payload.get("error") or "Registration failed")
        code = 409 if re.search(r"already registered|already exists", msg, re.IGNORECASE) else 400
        return JSONResponse({"error": msg}, status_code=code)

    user_obj = payload.get("user") if isinstance(payload.get("user"), dict) else payload
    if not isinstance(user_obj, dict) or not user_obj.get("id"):
        return JSONResponse({"error": "Registration failed"}, status_code=400)

    identities = user_obj.get("identities")
    if isinstance(identities, list) and len(identities) == 0:
        return JSONResponse({"error": "An account with this email already exists."}, status_code=409)

    access_token = payload.get("access_token")
    refresh_token = payload.get("refresh_token")
    mapped_user = map_supabase_auth_user(user_obj)

    if access_token:
        db = get_db_client(access_token)
        await ensure_user_workspace_defaults(db, mapped_user.id)
        return JSONResponse(
            {
                "user": mapped_user.__dict__,
                "session": {"access_token": access_token, "refresh_token": refresh_token},
                "needsEmailConfirmation": False,
            },
            status_code=201,
        )

    return JSONResponse(
        {
            "user": mapped_user.__dict__,
            "needsEmailConfirmation": True,
            "message": "Account created! Check your email to confirm your address before signing in.",
        },
        status_code=201,
    )


@router.post("/login")
async def login(body: LoginBody, request: Request) -> JSONResponse:
    ip = request.headers.get("x-forwarded-for") or (request.client.host if request.client else "local")
    rl = check_rate_limit(f"auth:login:{ip}", 25, 10 * 60 * 1000)
    if not rl.allowed:
        return JSONResponse({"error": "Too many login attempts. Please wait a few minutes."}, status_code=429)

    email = _normalize_email(body.email)
    supabase_url, supabase_key = get_supabase_config()

    async with httpx.AsyncClient(timeout=15.0) as client:
        res = await client.post(
            f"{supabase_url}/auth/v1/token?grant_type=password",
            headers={"apikey": supabase_key, "Content-Type": "application/json"},
            json={"email": email, "password": body.password},
        )

    payload: dict[str, Any] = res.json() if res.content else {}
    if res.status_code >= 400 or not isinstance(payload.get("user"), dict):
        msg = str(payload.get("error_description") or payload.get("msg") or "Invalid email or password.")
        code = 403 if re.search(r"confirm", msg, re.IGNORECASE) else 401
        return JSONResponse({"error": msg}, status_code=code)

    access_token = payload.get("access_token")
    refresh_token = payload.get("refresh_token")
    mapped_user = map_supabase_auth_user(payload["user"])

    if access_token:
        db = get_db_client(access_token)
        await ensure_user_workspace_defaults(db, mapped_user.id)

    return JSONResponse(
        {
            "user": mapped_user.__dict__,
            "session": {"access_token": access_token, "refresh_token": refresh_token},
        }
    )


@router.post("/logout")
async def logout(request: Request) -> dict[str, bool]:
    token = extract_bearer_token(request)
    if token:
        try:
            supabase_url, supabase_key = get_supabase_config()
            async with httpx.AsyncClient(timeout=8.0) as client:
                await client.post(
                    f"{supabase_url}/auth/v1/logout",
                    headers={"apikey": supabase_key, "Authorization": f"Bearer {token}"},
                )
        except Exception:
            pass
    return {"ok": True}


@router.get("/me")
async def me(request: Request) -> JSONResponse:
    token = extract_bearer_token(request)
    if not token:
        return JSONResponse({"user": None}, status_code=401)
    user = await verify_supabase_token(token)
    if not user:
        return JSONResponse({"user": None}, status_code=401)
    return JSONResponse({"user": user.__dict__})


@router.post("/bootstrap")
async def bootstrap(ctx: UserContext = Depends(get_current_user_context)) -> dict[str, Any]:
    await ensure_user_workspace_defaults(ctx.db, ctx.user.id)
    return {"ok": True, "user": ctx.user.__dict__}
