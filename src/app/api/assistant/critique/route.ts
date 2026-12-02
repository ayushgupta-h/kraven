import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUserContext, UnauthorizedError } from "@/lib/auth/session";
import { mapInternshipRow } from "@/lib/discovery/service";
import { getOrCreateProfile } from "@/lib/profile/profile-service";
import { critiqueApplicationDrafts } from "@/lib/assistant/assistant-service";

const CritiqueSchema = z.object({
  internshipId: z.string().min(1),
  resumeMd: z.string().default(""),
  coverLetterMd: z.string().default(""),
});

export async function POST(req: Request) {
  try {
    const { user, db, accessToken } = await requireUserContext();
    const parsed = CritiqueSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

    const { data: row } = await db
      .from("kraven_internships")
      .select("*")
      .eq("id", parsed.data.internshipId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!row) return NextResponse.json({ error: "Internship not found" }, { status: 404 });

    const profile = await getOrCreateProfile(user.id, accessToken);
    const doc = await critiqueApplicationDrafts(
      user.id,
      profile,
      mapInternshipRow(row as Parameters<typeof mapInternshipRow>[0]),
      parsed.data.resumeMd || profile.resumeRawText,
      parsed.data.coverLetterMd,
      accessToken
    );
    return NextResponse.json({ document: doc });
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    return NextResponse.json({ error: "Application critique failed" }, { status: 500 });
  }
}
