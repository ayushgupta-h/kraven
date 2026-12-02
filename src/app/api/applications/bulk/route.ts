import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/lib/auth/session";
import {
  APPLICATION_STATUSES,
  bulkUpsertApplications,
} from "@/lib/tracker/tracker-service";

const BulkSchema = z.object({
  internshipIds: z.array(z.string().min(1)).min(1).max(1000),
  status: z.enum(APPLICATION_STATUSES).default("saved"),
});

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const parsed = BulkSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid internshipIds list" }, { status: 400 });
    }

    const result = await bulkUpsertApplications({
      userId: user.id,
      internshipIds: parsed.data.internshipIds,
      status: parsed.data.status,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to bulk save applications" },
      { status: 500 }
    );
  }
}
