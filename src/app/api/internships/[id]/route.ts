import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/lib/auth/session";
import { dbGet, dbRun } from "@/lib/db";
import { mapInternshipRow } from "@/lib/discovery/service";
import { getMatchForInternship } from "@/lib/matching/evaluator";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const row = dbGet<Parameters<typeof mapInternshipRow>[0]>(
      `SELECT * FROM internships WHERE id = ? AND user_id = ?`,
      id,
      user.id
    );
    if (!row) {
      return NextResponse.json({ error: "Internship not found" }, { status: 404 });
    }
    const internship = mapInternshipRow(row);
    const match = getMatchForInternship(user.id, id);
    const application = dbGet<Record<string, unknown>>(
      `SELECT * FROM applications WHERE user_id = ? AND internship_id = ?`,
      user.id,
      id
    );
    return NextResponse.json({ internship, match, application: application ?? null });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load internship" }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    dbRun(`DELETE FROM internships WHERE id = ? AND user_id = ?`, id, user.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to delete internship" }, { status: 500 });
  }
}
