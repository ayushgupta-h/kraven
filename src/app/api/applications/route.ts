import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/lib/auth/session";
import type { OpportunityType } from "@/lib/discovery/types";
import {
  APPLICATION_STATUSES,
  listApplications,
  upsertApplication,
} from "@/lib/tracker/tracker-service";

const CreateSchema = z.object({
  internshipId: z.string().min(1),
  status: z.enum(APPLICATION_STATUSES).default("saved"),
  deadline: z.string().nullable().optional(),
  notes: z.string().max(4000).optional(),
});

export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const { searchParams } = new URL(req.url);
    const typeParam = searchParams.get("type");
    const opportunityType: OpportunityType | undefined =
      typeParam === "job" || typeParam === "internship" ? typeParam : undefined;
    const applications = await listApplications(user.id, opportunityType);
    return NextResponse.json({ applications });
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    return NextResponse.json({ error: "Failed to load applications" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const parsed = CreateSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

    const application = await upsertApplication({
      userId: user.id,
      internshipId: parsed.data.internshipId,
      status: parsed.data.status,
      deadline: parsed.data.deadline,
      notes: parsed.data.notes,
    });
    return NextResponse.json({ application }, { status: 201 });
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save application" },
      { status: 500 }
    );
  }
}
