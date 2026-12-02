import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/lib/auth/session";
import type { OpportunityType } from "@/lib/discovery/types";
import { listInterviewSessions } from "@/lib/interview/interview-service";

export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const { searchParams } = new URL(req.url);
    const typeParam = searchParams.get("type");
    const opportunityType: OpportunityType | undefined =
      typeParam === "job" || typeParam === "internship" ? typeParam : undefined;
    const sessions = await listInterviewSessions(user.id, opportunityType);
    return NextResponse.json({ sessions });
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    return NextResponse.json({ error: "Failed to load sessions" }, { status: 500 });
  }
}
