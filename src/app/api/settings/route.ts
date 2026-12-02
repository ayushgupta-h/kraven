import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUserContext, UnauthorizedError } from "@/lib/auth/session";
import { encryptSecret } from "@/lib/auth/crypto";
import { getEffectiveCredentials, parseProviderOrder } from "@/lib/ai/orchestrator";

const UpdateSettingsSchema = z.object({
  providerOrder: z.string().optional(),
  groqModel: z.string().min(2).max(100).optional(),
  openrouterModel: z.string().min(2).max(100).optional(),
  geminiModel: z.string().min(2).max(100).optional(),
  groqKey: z.string().optional(),
  openrouterKey: z.string().optional(),
  geminiKey: z.string().optional(),
  firecrawlKey: z.string().optional(),
});

export async function GET() {
  try {
    const { user, db, accessToken } = await requireUserContext();
    const [creds, { data: logs }] = await Promise.all([
      getEffectiveCredentials(user.id, undefined, accessToken),
      db
        .from("kraven_ai_call_logs")
        .select("id, task_type, provider, model, status, latency_ms, fallback_from, error, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

    return NextResponse.json({
      settings: {
        order: creds.order,
        models: creds.models,
        configured: {
          groq: Boolean(creds.keys.groq),
          openrouter: Boolean(creds.keys.openrouter),
          gemini: Boolean(creds.keys.gemini),
          firecrawl: Boolean(creds.firecrawlKey),
        },
      },
      logs: logs || [],
    });
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    return NextResponse.json({ error: "Failed to load settings" }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const { user, db, accessToken } = await requireUserContext();
    const parsed = UpdateSettingsSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "Invalid settings payload" }, { status: 400 });

    const { data: existingData } = await db
      .from("kraven_settings")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();

    const existing = existingData as Record<string, string> | null;
    const now = new Date().toISOString();

    const order = parsed.data.providerOrder
      ? parseProviderOrder(parsed.data.providerOrder).join(",")
      : existing?.provider_order || "groq,openrouter,gemini";

    await db.from("kraven_settings").upsert(
      {
        user_id: user.id,
        provider_order: order,
        groq_model: parsed.data.groqModel || existing?.groq_model || "qwen/qwen3.8-27b",
        openrouter_model:
          parsed.data.openrouterModel ||
          existing?.openrouter_model ||
          "nvidia/nemotron-3.5-lightning:free",
        gemini_model: parsed.data.geminiModel || existing?.gemini_model || "gemini-2.5-flash",
        encrypted_groq_key:
          parsed.data.groqKey !== undefined
            ? parsed.data.groqKey
              ? encryptSecret(parsed.data.groqKey.trim())
              : ""
            : existing?.encrypted_groq_key || "",
        encrypted_openrouter_key:
          parsed.data.openrouterKey !== undefined
            ? parsed.data.openrouterKey
              ? encryptSecret(parsed.data.openrouterKey.trim())
              : ""
            : existing?.encrypted_openrouter_key || "",
        encrypted_gemini_key:
          parsed.data.geminiKey !== undefined
            ? parsed.data.geminiKey
              ? encryptSecret(parsed.data.geminiKey.trim())
              : ""
            : existing?.encrypted_gemini_key || "",
        encrypted_firecrawl_key:
          parsed.data.firecrawlKey !== undefined
            ? parsed.data.firecrawlKey
              ? encryptSecret(parsed.data.firecrawlKey.trim())
              : ""
            : existing?.encrypted_firecrawl_key || "",
        updated_at: now,
      },
      { onConflict: "user_id" }
    );

    const creds = await getEffectiveCredentials(user.id, undefined, accessToken);
    return NextResponse.json({
      settings: {
        order: creds.order,
        models: creds.models,
        configured: {
          groq: Boolean(creds.keys.groq),
          openrouter: Boolean(creds.keys.openrouter),
          gemini: Boolean(creds.keys.gemini),
          firecrawl: Boolean(creds.firecrawlKey),
        },
      },
    });
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    return NextResponse.json({ error: "Failed to save settings" }, { status: 500 });
  }
}
