import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/lib/auth/session";
import { listGeneratedDocuments } from "@/lib/assistant/assistant-service";

export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const { searchParams } = new URL(req.url);
    const internshipId = searchParams.get("internshipId") || undefined;
    const documents = await listGeneratedDocuments(user.id, internshipId);
    return NextResponse.json({ documents });
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    return NextResponse.json({ error: "Failed to load documents" }, { status: 500 });
  }
}
