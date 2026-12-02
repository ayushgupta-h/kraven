import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/lib/auth/session";
import type { OpportunityType } from "@/lib/discovery/types";
import { exportApplicationsExcel } from "@/lib/tracker/excel-export";

export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const { searchParams } = new URL(req.url);
    const typeParam = searchParams.get("type");
    const opportunityType: OpportunityType | undefined =
      typeParam === "job" || typeParam === "internship" ? typeParam : undefined;
    const buf = await exportApplicationsExcel(user.id, opportunityType);
    const filename =
      opportunityType === "job" ? "internops-jobs.xlsx" : "internops-applications.xlsx";
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to export Excel sheet" },
      { status: 500 }
    );
  }
}
