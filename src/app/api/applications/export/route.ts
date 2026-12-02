import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/lib/auth/session";
import type { OpportunityType } from "@/lib/discovery/types";
import { exportApplicationsCsv } from "@/lib/tracker/tracker-service";

export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const { searchParams } = new URL(req.url);
    const typeParam = searchParams.get("type");
    const opportunityType: OpportunityType | undefined =
      typeParam === "job" || typeParam === "internship" ? typeParam : undefined;
    const csv = await exportApplicationsCsv(user.id, opportunityType);
    const filename =
      opportunityType === "job" ? "internops-jobs.csv" : "internops_tracker.csv";
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    return NextResponse.json({ error: "Failed to export CSV" }, { status: 500 });
  }
}
