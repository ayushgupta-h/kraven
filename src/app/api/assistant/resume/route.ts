import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/lib/auth/session";
import { dbGet } from "@/lib/db";
import { mapInternshipRow } from "@/lib/discovery/service";
import { getOrCreateProfile } from "@/lib/profile/profile-service";
import { generateTailoredResume } from "@/lib/assistant/assistant-service";

const ResumeSchema = z.object({ internshipId: z.string().min(1) });

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const parsed = ResumeSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

    const row = dbGet<Parameters<typeof mapInternshipRow>[0]>(
      `SELECT * FROM internships WHERE id = ? AND user_id = ?`,
      parsed.data.internshipId,
      user.id
    );
    if (!row) return NextResponse.json({ error: "Internship not found" }, { status: 404 });

    const profile = getOrCreateProfile(user.id);
    const doc = await generateTailoredResume(
      user.id,
      user.name,
      user.email,
      profile,
      mapInternshipRow(row)
    );
    return NextResponse.json({ document: doc });
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    return NextResponse.json({ error: "Resume generation failed" }, { status: 500 });
  }
}
