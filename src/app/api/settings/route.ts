import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/lib/auth/session";
import { dbAll, dbGet, dbRun } from "@/lib/db";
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
    const user = await requireUser();
    const creds = getEffectiveCredentials(user.id);
    const logs = dbAll<Record<string, unknown>>(
      `SELECT id, task_type, provider, model, status, latency_ms, fallback_from, error, created_at
       FROM ai_call_logs
       WHERE user_id = ? OR user_id IS NULL
       ORDER BY created_at DESC LIMIT 20`,
      user.id
    );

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
      logs,
    });
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    return NextResponse.json({ error: "Failed to load settings" }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const user = await requireUser();
    const parsed = UpdateSettingsSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "Invalid settings payload" }, { status: 400 });

    const existing = dbGet<Record<string, string>>(
      `SELECT * FROM user_settings WHERE user_id = ?`,
      user.id
    );
    const now = new Date().toISOString();

    if (!existing) {
      dbRun(`INSERT INTO user_settings (user_id, updated_at) VALUES (?, ?)`, user.id, now);
    }

    const order = parsed.data.providerOrder
      ? parseProviderOrder(parsed.data.providerOrder).join(",")
      : existing?.provider_order || "groq,openrouter,gemini";

    dbRun(
      `UPDATE user_settings SET
        provider_order = ?,
        groq_model = ?,
        openrouter_model = ?,
        gemini_model = ?,
        encrypted_groq_key = ?,
        encrypted_openrouter_key = ?,
        encrypted_gemini_key = ?,
        encrypted_firecrawl_key = ?,
        updated_at = ?
       WHERE user_id = ?`,
      order,
      parsed.data.groqModel || existing?.groq_model || "qwen/qwen3.8-27b",
      parsed.data.openrouterModel || existing?.openrouter_model || "nvidia/nemotron-3.5-lightning:free",
      parsed.data.geminiModel || existing?.gemini_model || "gemini-2.5-flash",
      parsed.data.groqKey !== undefined
        ? parsed.data.groqKey
          ? encryptSecret(parsed.data.groqKey.trim())
          : ""
        : existing?.encrypted_groq_key || "",
      parsed.data.openrouterKey !== undefined
        ? parsed.data.openrouterKey
          ? encryptSecret(parsed.data.openrouterKey.trim())
          : ""
        : existing?.encrypted_openrouter_key || "",
      parsed.data.geminiKey !== undefined
        ? parsed.data.geminiKey
          ? encryptSecret(parsed.data.geminiKey.trim())
          : ""
        : existing?.encrypted_gemini_key || "",
      parsed.data.firecrawlKey !== undefined
        ? parsed.data.firecrawlKey
          ? encryptSecret(parsed.data.firecrawlKey.trim())
          : ""
        : existing?.encrypted_firecrawl_key || "",
      now,
      user.id
    );

    const creds = getEffectiveCredentials(user.id);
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
