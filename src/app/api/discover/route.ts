import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUserContext, UnauthorizedError } from "@/lib/auth/session";
import { enqueueBackgroundJob } from "@/lib/jobs/worker";
import { checkRateLimit } from "@/lib/security/rate-limiter";

const DiscoverSchema = z.object({
  opportunityType: z.enum(["internship", "job"]).default("internship"),
  query: z.string().max(160).default(""),
  domains: z.array(z.string()).default([]),
  regions: z.array(z.string()).default([]),
  sources: z
    .array(z.enum(["firecrawl", "greenhouse", "lever", "ashby", "remotive", "arbeitnow"]))
    .min(1)
    .default(["greenhouse", "lever", "ashby", "remotive", "arbeitnow", "firecrawl"]),
  customUrls: z.array(z.string().trim()).max(6).default([]),
});

export async function POST(req: Request) {
  try {
    const { user, accessToken } = await requireUserContext();
    const rl = checkRateLimit(`discover:${user.id}`, 8, 5 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Discovery rate limit reached. Please wait a few minutes." },
        { status: 429 }
      );
    }

    const body = await req.json();
    const parsed = DiscoverSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid discovery payload" },
        { status: 400 }
      );
    }

    const job = await enqueueBackgroundJob(user.id, "discovery_run", parsed.data, accessToken);
    return NextResponse.json({ job }, { status: 202 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to start discovery" },
      { status: 500 }
    );
  }
}
