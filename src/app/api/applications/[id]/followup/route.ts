import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/lib/auth/session";
import { draftFollowUpMessage } from "@/lib/tracker/tracker-service";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const body = (await req.json().catch(() => ({}))) as { markSent?: boolean };
    const result = await draftFollowUpMessage(user.id, user.name, id, Boolean(body.markSent));
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    return NextResponse.json({ error: "Failed to generate follow-up" }, { status: 500 });
  }
}
