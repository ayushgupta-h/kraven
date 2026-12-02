from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field

from app.auth.session import UserContext, get_current_user_context
from app.tracker.excel_export import export_applications_excel
from app.tracker.tracker_service import (
    bulk_upsert_applications,
    draft_followup_message,
    export_applications_csv,
    list_applications,
    update_application,
    upsert_application,
)

router = APIRouter(prefix="/api/applications", tags=["applications"])

StatusLiteral = Literal["saved", "applied", "shortlisted", "interviewed", "selected", "rejected"]


class CreateApplicationBody(BaseModel):
    internshipId: str = Field(min_length=1)
    status: StatusLiteral = "saved"
    deadline: str | None = None
    notes: str | None = Field(default=None, max_length=4000)


class BulkApplicationBody(BaseModel):
    internshipIds: list[str] = Field(min_length=1, max_length=1000)
    status: StatusLiteral = "saved"


class PatchApplicationBody(BaseModel):
    status: StatusLiteral | None = None
    deadline: str | None = None
    nextInterviewAt: str | None = None
    notes: str | None = Field(default=None, max_length=4000)


class FollowUpBody(BaseModel):
    markSent: bool = False


@router.get("")
async def get_applications(
    type: str | None = Query(default=None),
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    opp_type = type if type in ("job", "internship") else None
    apps = await list_applications(ctx.user.id, opp_type, ctx.access_token)
    return {"applications": apps}


@router.post("", status_code=201)
async def post_application(
    body: CreateApplicationBody,
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    try:
        kwargs: dict[str, Any] = {
            "user_id": ctx.user.id,
            "internship_id": body.internshipId,
            "status": body.status,
            "access_token": ctx.access_token,
        }
        if "deadline" in body.model_fields_set:
            kwargs["deadline"] = body.deadline
        if body.notes is not None:
            kwargs["notes"] = body.notes
        app = await upsert_application(**kwargs)
        return {"application": app}
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/bulk", status_code=201)
async def bulk_applications(
    body: BulkApplicationBody,
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, int]:
    return await bulk_upsert_applications(
        user_id=ctx.user.id,
        internship_ids=body.internshipIds,
        status=body.status,
        access_token=ctx.access_token,
    )


@router.get("/export")
async def export_csv(
    type: str | None = Query(default=None),
    ctx: UserContext = Depends(get_current_user_context),
) -> Response:
    opp_type = type if type in ("job", "internship") else None
    csv_text = await export_applications_csv(ctx.user.id, opp_type, ctx.access_token)
    filename = "internops-jobs.csv" if opp_type == "job" else "internops_tracker.csv"
    return Response(
        content=csv_text,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/export-xlsx")
async def export_xlsx(
    type: str | None = Query(default=None),
    ctx: UserContext = Depends(get_current_user_context),
) -> Response:
    opp_type = type if type in ("job", "internship") else None
    buf = await export_applications_excel(ctx.user.id, opp_type, ctx.access_token)
    filename = "internops-jobs.xlsx" if opp_type == "job" else "internops-applications.xlsx"
    return Response(
        content=buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.patch("/{application_id}")
async def patch_application(
    application_id: str,
    body: PatchApplicationBody,
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    kwargs: dict[str, Any] = {
        "user_id": ctx.user.id,
        "application_id": application_id,
        "access_token": ctx.access_token,
    }
    if "status" in body.model_fields_set:
        kwargs["status"] = body.status
    if "deadline" in body.model_fields_set:
        kwargs["deadline"] = body.deadline
    if "nextInterviewAt" in body.model_fields_set:
        kwargs["next_interview_at"] = body.nextInterviewAt
    if "notes" in body.model_fields_set:
        kwargs["notes"] = body.notes
    try:
        app = await update_application(**kwargs)
        return {"application": app}
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.delete("/{application_id}")
async def delete_application(
    application_id: str,
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, bool]:
    await ctx.db.table("kraven_applications").delete().eq("id", application_id).eq("user_id", ctx.user.id).execute()
    return {"ok": True}


@router.post("/{application_id}/followup")
async def followup_application(
    application_id: str,
    body: FollowUpBody | None = None,
    ctx: UserContext = Depends(get_current_user_context),
) -> dict[str, Any]:
    try:
        return await draft_followup_message(
            ctx.user.id,
            ctx.user.name,
            application_id,
            bool(body.markSent) if body else False,
            ctx.access_token,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
