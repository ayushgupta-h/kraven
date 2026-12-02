import { NextResponse } from "next/server";
import { requireUserContext, UnauthorizedError } from "@/lib/auth/session";
import { mapInternshipRow } from "@/lib/discovery/service";
import { getMatchForInternship } from "@/lib/matching/evaluator";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user, db, accessToken } = await requireUserContext();
    const { id } = await context.params;

    const { data: row } = await db
      .from("kraven_internships")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!row) {
      return NextResponse.json({ error: "Internship not found" }, { status: 404 });
    }
    const internship = mapInternshipRow(row as Parameters<typeof mapInternshipRow>[0]);
    const [match, { data: application }] = await Promise.all([
      getMatchForInternship(user.id, id, accessToken),
      db
        .from("kraven_applications")
        .select("*")
        .eq("user_id", user.id)
        .eq("internship_id", id)
        .maybeSingle(),
    ]);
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
    const { user, db } = await requireUserContext();
    const { id } = await context.params;
    await db.from("kraven_internships").delete().eq("id", id).eq("user_id", user.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to delete internship" }, { status: 500 });
  }
}
