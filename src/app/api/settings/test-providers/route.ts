import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/lib/auth/session";
import { testAllProviders } from "@/lib/ai/orchestrator";

export async function POST() {
  try {
    const user = await requireUser();
    const report = await testAllProviders(user.id);
    return NextResponse.json(report);
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    return NextResponse.json({ error: "Provider test failed" }, { status: 500 });
  }
}
