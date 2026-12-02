import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/lib/auth/session";
import { exportSelectedInternshipsExcel } from "@/lib/tracker/excel-export";

const ExportSchema = z.object({
  internshipIds: z.array(z.string().min(1)).max(1000).default([]),
});

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const parsed = ExportSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid internshipIds list" }, { status: 400 });
    }

    const buf = await exportSelectedInternshipsExcel(
      user.id,
      parsed.data.internshipIds
    );
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="internops-opportunities.xlsx"',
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
