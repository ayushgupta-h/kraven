from __future__ import annotations

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_allowed_origins
from app.routers import (
    applications,
    assistant,
    auth,
    dashboard,
    discovery,
    internships,
    interview,
    jobs,
    match,
    profile,
    roadmap,
    settings,
)

app = FastAPI(
    title="InternOps Backend API",
    version="2.0.0",
    telemetry={"tracing": False, "metrics": False, "logs": False},
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_allowed_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)


@app.exception_handler(HTTPException)
async def http_exception_handler(_request: Request, exc: HTTPException) -> JSONResponse:
    return JSONResponse({"error": str(exc.detail)}, status_code=exc.status_code)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(_request: Request, exc: RequestValidationError) -> JSONResponse:
    first_err = exc.errors()[0] if exc.errors() else {}
    msg = first_err.get("msg") or "Invalid request payload"
    return JSONResponse({"error": str(msg)}, status_code=400)


@app.get("/api/health")
async def health() -> dict[str, object]:
    return {"ok": True, "service": "internops-python-backend"}


app.include_router(auth.router)
app.include_router(profile.router)
app.include_router(settings.router)
app.include_router(dashboard.router)
app.include_router(discovery.router)
app.include_router(internships.router)
app.include_router(match.router)
app.include_router(jobs.router)
app.include_router(applications.router)
app.include_router(assistant.router)
app.include_router(interview.router)
app.include_router(roadmap.router)
