import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/lib/auth/session";
import { dbAll } from "@/lib/db";

export async function GET() {
  try {
    const user = await requireUser();
    const runs = dbAll<Record<string, unknown>>(
      `SELECT id, query, domains_json, regions_json, sources_json, total_found,
              new_added, duplicates_skipped, expired_flagged, status, error,
              started_at, completed_at
       FROM discovery_runs
       WHERE user_id = ?
       ORDER BY started_at DESC
       LIMIT 15`,
      user.id
    );
    return NextResponse.json({ runs });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load discovery runs" }, { status: 500 });
  }
}
