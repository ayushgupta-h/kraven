import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/lib/auth/session";
import { submitInterviewTurn } from "@/lib/interview/interview-service";

const Schema = z.object({
  sessionId: z.string().min(1),
  answer: z.string().min(1).max(6000),
  finish: z.boolean().default(false),
});

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const parsed = Schema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "Answer cannot be empty" }, { status: 400 });

    const session = await submitInterviewTurn({
      userId: user.id,
      sessionId: parsed.data.sessionId,
      answer: parsed.data.answer,
      finish: parsed.data.finish,
    });
    return NextResponse.json({ session });
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to submit answer" },
      { status: 500 }
    );
  }
}
