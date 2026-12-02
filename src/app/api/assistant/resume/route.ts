import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUserContext, UnauthorizedError } from "@/lib/auth/session";
import { mapInternshipRow } from "@/lib/discovery/service";
import { getOrCreateProfile } from "@/lib/profile/profile-service";
import { generateTailoredResume } from "@/lib/assistant/assistant-service";

const ResumeSchema = z.object({ internshipId: z.string().min(1) });

export async function POST(req: Request) {
  try {
    const { user, db, accessToken } = await requireUserContext();
    const parsed = ResumeSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

    const { data: row } = await db
      .from("kraven_internships")
      .select("*")
      .eq("id", parsed.data.internshipId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!row) return NextResponse.json({ error: "Internship not found" }, { status: 404 });

    const profile = await getOrCreateProfile(user.id, accessToken);
    const doc = await generateTailoredResume(
      user.id,
      user.name,
      user.email,
      profile,
      mapInternshipRow(row as Parameters<typeof mapInternshipRow>[0]),
      accessToken
    );
    return NextResponse.json({ document: doc });
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    return NextResponse.json({ error: "Resume generation failed" }, { status: 500 });
  }
}
