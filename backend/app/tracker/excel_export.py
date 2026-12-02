from __future__ import annotations

import asyncio
import io
import re
from typing import Any
from urllib.parse import urlparse

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from app.db.client import get_db_client
from app.discovery.service import map_internship_row
from app.matching.evaluator import list_all_matches_for_user
from app.tracker.tracker_service import list_applications

_FORMULA_PREFIX_RE = re.compile(r"^[=+\-@\t\r]")


def safe_excel_text(value: Any) -> str:
    if value is None:
        return ""
    text = str(value).replace("\r\n", " ").replace("\n", " ").strip()
    if not text:
        return ""
    return f"'{text}" if _FORMULA_PREFIX_RE.match(text) else text


def safe_http_url(raw: str | None) -> str | None:
    if not raw:
        return None
    trimmed = raw.strip()
    if not re.match(r"^https?://\S+$", trimmed, re.IGNORECASE):
        return None
    try:
        parsed = urlparse(trimmed)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            return None
        return trimmed
    except Exception:
        return None


def build_internships_workbook_bytes(
    rows: list[dict[str, Any]],
    sheet_name: str = "Internships & Jobs",
) -> bytes:
    wb = Workbook()
    ws = wb.active
    assert ws is not None
    ws.title = sheet_name[:31]
    ws.views.sheetView[0].showGridLines = True
    ws.freeze_panes = "A2"

    columns = [
        ("Title", 36),
        ("Company", 24),
        ("Status", 14),
        ("Domains", 28),
        ("Region", 14),
        ("Location", 24),
        ("Work Mode", 14),
        ("Stipend / Salary", 20),
        ("Duration", 16),
        ("Match Score (%)", 16),
        ("Fit Band", 16),
        ("Eligibility", 14),
        ("Deadline", 14),
        ("Applied Date", 14),
        ("Next Interview", 14),
        ("Direct Apply Link", 46),
        ("Source Posting URL", 46),
        ("Source", 18),
        ("Contact Email", 28),
        ("Notes", 36),
    ]

    header_fill = PatternFill(start_color="0B2419", end_color="0B2419", fill_type="solid")
    header_font = Font(bold=True, color="F0FDF4", size=11)
    header_border = Border(bottom=Side(style="thin", color="10B981"))
    header_align = Alignment(vertical="center", horizontal="left")

    ws.append([col[0] for col in columns])
    ws.row_dimensions[1].height = 26
    for idx, (_, width) in enumerate(columns, start=1):
        col_letter = get_column_letter(idx)
        ws.column_dimensions[col_letter].width = width
        cell = ws.cell(row=1, column=idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.border = header_border
        cell.alignment = header_align

    ws.auto_filter.ref = f"A1:{get_column_letter(len(columns))}1"

    zebra_fill = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")
    row_border = Border(bottom=Side(style="thin", color="E2E8F0"))
    row_align = Alignment(vertical="center", horizontal="left", wrap_text=False)
    link_font = Font(color="047857", underline="single")

    for row_idx, item in enumerate(rows, start=2):
        direct_apply = safe_http_url(item.get("applyUrl")) or safe_http_url(item.get("sourceUrl"))
        source_link = safe_http_url(item.get("sourceUrl"))
        raw_score = item.get("overallScore")
        score_cell = int(float(raw_score) + 0.5) if isinstance(raw_score, (int, float)) else ""

        values = [
            safe_excel_text(item.get("title")),
            safe_excel_text(item.get("company")),
            safe_excel_text(item.get("status")),
            safe_excel_text(", ".join(item.get("domainTags") or [])),
            safe_excel_text(item.get("region")),
            safe_excel_text(item.get("location")),
            safe_excel_text(item.get("workMode")),
            safe_excel_text(item.get("stipendText")),
            safe_excel_text(item.get("duration")),
            score_cell,
            safe_excel_text(item.get("fitBand") or ""),
            safe_excel_text(item.get("eligibilityGate") or ""),
            safe_excel_text(str(item["deadline"])[:10] if item.get("deadline") else ""),
            safe_excel_text(str(item["appliedAt"])[:10] if item.get("appliedAt") else ""),
            safe_excel_text(str(item["nextInterviewAt"])[:10] if item.get("nextInterviewAt") else ""),
            "",
            "",
            safe_excel_text(item.get("sourceName")),
            safe_excel_text(item.get("contactEmail")),
            safe_excel_text(item.get("notes")),
        ]
        ws.append(values)
        ws.row_dimensions[row_idx].height = 20

        is_zebra = (row_idx - 2) % 2 == 1
        for col_idx in range(1, len(columns) + 1):
            c = ws.cell(row=row_idx, column=col_idx)
            c.alignment = row_align
            c.border = row_border
            if is_zebra:
                c.fill = zebra_fill

        if direct_apply:
            c_apply = ws.cell(row=row_idx, column=16)
            c_apply.value = direct_apply
            c_apply.hyperlink = direct_apply
            c_apply.font = link_font

        if source_link:
            c_src = ws.cell(row=row_idx, column=17)
            c_src.value = source_link
            c_src.hyperlink = source_link
            c_src.font = link_font

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


async def export_applications_excel(
    user_id: str,
    opportunity_type: str | None = None,
    access_token: str | None = None,
) -> bytes:
    apps = await list_applications(user_id, opportunity_type, access_token)
    rows = [
        {
            "title": a["title"],
            "company": a["company"],
            "status": a["status"],
            "domainTags": a["domainTags"],
            "region": a["region"],
            "location": a["location"],
            "workMode": a["workMode"],
            "stipendText": a["stipendText"],
            "duration": a["duration"],
            "overallScore": a["overallScore"],
            "fitBand": a["fitBand"],
            "eligibilityGate": a["eligibilityGate"],
            "deadline": a["deadline"],
            "appliedAt": a["appliedAt"],
            "nextInterviewAt": a["nextInterviewAt"],
            "applyUrl": a["applyUrl"],
            "sourceUrl": a["sourceUrl"],
            "sourceName": a["sourceName"],
            "contactEmail": a["contactEmail"],
            "notes": a["notes"],
        }
        for a in apps
    ]
    sheet = "Tracked Jobs" if opportunity_type == "job" else "Tracked Applications"
    return build_internships_workbook_bytes(rows, sheet_name=sheet)


async def export_selected_internships_excel(
    user_id: str,
    internship_ids: list[str],
    access_token: str | None = None,
) -> bytes:
    unique_ids = list(dict.fromkeys(i.strip() for i in internship_ids if i.strip()))
    db = get_db_client(access_token)
    raw_rows = (
        await db.table("kraven_internships")
        .select("*")
        .eq("user_id", user_id)
        .order("discovered_at", ascending=False)
        .execute()
    ) or []

    mapped_by_id = {row["id"]: map_internship_row(row) for row in raw_rows}
    selected_list = [mapped_by_id[i] for i in unique_ids if i in mapped_by_id] if unique_ids else list(mapped_by_id.values())

    matches, apps = await asyncio.gather(
        list_all_matches_for_user(user_id, access_token),
        list_applications(user_id, None, access_token),
    )
    apps_by_id = {a["internshipId"]: a for a in apps}

    rows: list[dict[str, Any]] = []
    for item in selected_list:
        m = matches.get(item["id"])
        app = apps_by_id.get(item["id"])
        rows.append(
            {
                "title": item["title"],
                "company": item["company"],
                "status": app["status"] if app else "not_saved",
                "domainTags": item["domainTags"],
                "region": item["region"],
                "location": item["location"],
                "workMode": item["workMode"],
                "stipendText": item["stipendText"],
                "duration": item["duration"],
                "overallScore": m["overallScore"] if m else None,
                "fitBand": m["fitBand"] if m else None,
                "eligibilityGate": m["eligibilityGate"] if m else None,
                "deadline": app["deadline"] if app else item["deadline"],
                "appliedAt": app["appliedAt"] if app else None,
                "nextInterviewAt": app["nextInterviewAt"] if app else None,
                "applyUrl": item["applyUrl"],
                "sourceUrl": item["sourceUrl"],
                "sourceName": item["sourceName"],
                "contactEmail": item["contactEmail"],
                "notes": app["notes"] if app else "",
            }
        )

    return build_internships_workbook_bytes(rows, sheet_name="Discovered Opportunities")
