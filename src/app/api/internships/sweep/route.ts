import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/lib/auth/session";
import { enqueueBackgroundJob } from "@/lib/jobs/worker";

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = (await req.json().catch(() => ({}))) as { checkLive?: boolean };
    const job = enqueueBackgroundJob(user.id, "expiry_sweep", {
      checkLive: Boolean(body.checkLive),
    });
    return NextResponse.json({ job }, { status: 202 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to start expiry sweep" }, { status: 500 });
  }
}
