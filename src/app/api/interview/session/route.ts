import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/lib/auth/session";
import { dbGet } from "@/lib/db";
import { mapInternshipRow } from "@/lib/discovery/service";
import { getOrCreateProfile } from "@/lib/profile/profile-service";
import { startMockInterview } from "@/lib/interview/interview-service";

const Schema = z.object({
  internshipId: z.string().min(1),
  difficulty: z.enum(["Screening", "Technical", "Deep Dive", "Behavioral"]).default("Technical"),
});

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const parsed = Schema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

    const row = dbGet<Parameters<typeof mapInternshipRow>[0]>(
      `SELECT * FROM internships WHERE id = ? AND user_id = ?`,
      parsed.data.internshipId,
      user.id
    );
    if (!row) return NextResponse.json({ error: "Internship not found" }, { status: 404 });

    const profile = getOrCreateProfile(user.id);
    const session = await startMockInterview({
      userId: user.id,
      profile,
      internship: mapInternshipRow(row),
      difficulty: parsed.data.difficulty,
    });
    return NextResponse.json({ session }, { status: 201 });
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    return NextResponse.json({ error: "Failed to start mock interview" }, { status: 500 });
  }
}
