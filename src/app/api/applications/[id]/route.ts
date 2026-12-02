import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/lib/auth/session";
import { dbRun } from "@/lib/db";
import { APPLICATION_STATUSES, updateApplication } from "@/lib/tracker/tracker-service";

const PatchSchema = z.object({
  status: z.enum(APPLICATION_STATUSES).optional(),
  deadline: z.string().nullable().optional(),
  nextInterviewAt: z.string().nullable().optional(),
  notes: z.string().max(4000).optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const parsed = PatchSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "Invalid update payload" }, { status: 400 });

    const application = updateApplication({
      userId: user.id,
      applicationId: id,
      ...parsed.data,
    });
    return NextResponse.json({ application });
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update application" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    dbRun(`DELETE FROM applications WHERE id = ? AND user_id = ?`, id, user.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    return NextResponse.json({ error: "Failed to delete application" }, { status: 500 });
  }
}
