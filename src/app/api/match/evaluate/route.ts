import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUserContext, UnauthorizedError } from "@/lib/auth/session";
import { mapInternshipRow } from "@/lib/discovery/service";
import { evaluateAndSaveMatch } from "@/lib/matching/evaluator";

const EvaluateSchema = z.object({
  internshipId: z.string().min(1),
  useAi: z.boolean().default(true),
});

export async function POST(req: Request) {
  try {
    const { user, db, accessToken } = await requireUserContext();
    const body = await req.json();
    const parsed = EvaluateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid internshipId" }, { status: 400 });
    }

    const { data: row } = await db
      .from("kraven_internships")
      .select("*")
      .eq("id", parsed.data.internshipId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!row) {
      return NextResponse.json({ error: "Internship not found" }, { status: 404 });
    }

    const match = await evaluateAndSaveMatch(
      user.id,
      mapInternshipRow(row as Parameters<typeof mapInternshipRow>[0]),
      parsed.data.useAi,
      accessToken
    );
    return NextResponse.json({ match });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to evaluate internship" }, { status: 500 });
  }
}
