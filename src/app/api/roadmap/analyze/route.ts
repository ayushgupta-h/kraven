import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/lib/auth/session";
import type { OpportunityType } from "@/lib/discovery/types";
import { generateSkillGapRoadmap } from "@/lib/roadmap/roadmap-service";

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = (await req.json().catch(() => ({}))) as { opportunityType?: string };
    const opportunityType: OpportunityType =
      body.opportunityType === "job" ? "job" : "internship";
    const snapshot = await generateSkillGapRoadmap(user.id, opportunityType);
    return NextResponse.json({ snapshot });
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    return NextResponse.json({ error: "Failed to analyze skill gaps" }, { status: 500 });
  }
}
