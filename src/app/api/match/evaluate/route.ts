import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/lib/auth/session";
import { dbGet } from "@/lib/db";
import { mapInternshipRow } from "@/lib/discovery/service";
import { evaluateAndSaveMatch } from "@/lib/matching/evaluator";

const EvaluateSchema = z.object({
  internshipId: z.string().min(1),
  useAi: z.boolean().default(true),
});

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = await req.json();
    const parsed = EvaluateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid internshipId" }, { status: 400 });
    }

    const row = dbGet<Parameters<typeof mapInternshipRow>[0]>(
      `SELECT * FROM internships WHERE id = ? AND user_id = ?`,
      parsed.data.internshipId,
      user.id
    );
    if (!row) {
      return NextResponse.json({ error: "Internship not found" }, { status: 404 });
    }

    const match = await evaluateAndSaveMatch(
      user.id,
      mapInternshipRow(row),
      parsed.data.useAi
    );
    return NextResponse.json({ match });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to evaluate internship" }, { status: 500 });
  }
}
