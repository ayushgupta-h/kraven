import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/lib/auth/session";
import { listBackgroundJobs } from "@/lib/jobs/worker";

export async function GET() {
  try {
    const user = await requireUser();
    const jobs = await listBackgroundJobs(user.id, 15);
    return NextResponse.json({ jobs });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load background jobs" }, { status: 500 });
  }
}
