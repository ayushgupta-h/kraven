import { NextResponse } from "next/server";
import { requireUserContext, UnauthorizedError } from "@/lib/auth/session";
import type { OpportunityType } from "@/lib/discovery/types";
import { enqueueBackgroundJob } from "@/lib/jobs/worker";

export async function POST(req: Request) {
  try {
    const { user, accessToken } = await requireUserContext();
    const body = (await req.json().catch(() => ({}))) as {
      limit?: number;
      opportunityType?: OpportunityType;
    };
    const job = await enqueueBackgroundJob(
      user.id,
      "batch_match",
      {
        limit: Math.min(40, Math.max(1, body.limit ?? 15)),
        opportunityType:
          body.opportunityType === "job" || body.opportunityType === "internship"
            ? body.opportunityType
            : undefined,
      },
      accessToken
    );
    return NextResponse.json({ job }, { status: 202 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to enqueue batch match" }, { status: 500 });
  }
}
