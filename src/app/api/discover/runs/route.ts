import { NextResponse } from "next/server";
import { requireUserContext, UnauthorizedError } from "@/lib/auth/session";

export async function GET() {
  try {
    const { user, db } = await requireUserContext();
    const { data: runs } = await db
      .from("kraven_discovery_runs")
      .select(
        "id, query, domains_json, regions_json, sources_json, total_found, new_added, duplicates_skipped, expired_flagged, status, error, started_at, completed_at"
      )
      .eq("user_id", user.id)
      .order("started_at", { ascending: false })
      .limit(15);
    return NextResponse.json({ runs: runs || [] });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load discovery runs" }, { status: 500 });
  }
}
