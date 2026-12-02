import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUserContext, UnauthorizedError } from "@/lib/auth/session";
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
    const { user, accessToken } = await requireUserContext();
    const { id } = await context.params;
    const parsed = PatchSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "Invalid update payload" }, { status: 400 });

    const application = await updateApplication({
      userId: user.id,
      applicationId: id,
      ...parsed.data,
      accessToken,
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
    const { user, db } = await requireUserContext();
    const { id } = await context.params;
    await db.from("kraven_applications").delete().eq("id", id).eq("user_id", user.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    return NextResponse.json({ error: "Failed to delete application" }, { status: 500 });
  }
}
