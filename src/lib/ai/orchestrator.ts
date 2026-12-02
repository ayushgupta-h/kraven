import crypto from "node:crypto";
import { z } from "zod";
import { getDbClient } from "@/lib/db";
import { decryptSecret } from "@/lib/auth/crypto";
import { logEvent, redactSecrets } from "@/lib/security/logger";

export type AiProviderName = "groq" | "openrouter" | "gemini";

export interface ProviderCredentials {
  order: AiProviderName[];
  keys: Record<AiProviderName, string>;
  models: Record<AiProviderName, string>;
  firecrawlKey: string;
}

export interface AiCompletionRequest {
  taskType: string;
  userId?: string;
  accessToken?: string;
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
  overrideConfig?: Partial<ProviderCredentials>;
}

export interface AiFailoverAttempt {
  provider: AiProviderName;
  model: string;
  error: string;
  latencyMs: number;
}

export interface AiCompletionResult {
  content: string;
  provider: AiProviderName;
  model: string;
  latencyMs: number;
  failovers: AiFailoverAttempt[];
}

export interface AiJsonResult<T> extends AiCompletionResult {
  data: T;
}

interface UserSettingsRow {
  provider_order: string;
  encrypted_groq_key: string;
  encrypted_openrouter_key: string;
  encrypted_gemini_key: string;
  encrypted_firecrawl_key: string;
  groq_model: string;
  openrouter_model: string;
  gemini_model: string;
}

export const DEFAULT_MODELS: Record<AiProviderName, string> = {
  groq: "qwen/qwen3.8-27b",
  openrouter: "nvidia/nemotron-3.5-lightning:free",
  gemini: "gemini-2.5-flash",
};

const OPENROUTER_FALLBACK_MODELS = [
  "baidu/ernie-5.5-flash-preview:free",
  "google/gemma-4-31b-it:free",
  "google/gemma-4-26b-a4b-it:free",
];

const GROQ_FALLBACK_MODELS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];

export function parseProviderOrder(raw?: string): AiProviderName[] {
  const valid: AiProviderName[] = ["groq", "openrouter", "gemini"];
  if (!raw) return valid;
  const parsed = raw
    .split(",")
    .map((s) => s.trim().toLowerCase() as AiProviderName)
    .filter((s, idx, arr) => valid.includes(s) && arr.indexOf(s) === idx);
  for (const p of valid) {
    if (!parsed.includes(p)) parsed.push(p);
  }
  return parsed;
}

export async function getEffectiveCredentials(
  userId?: string,
  override?: Partial<ProviderCredentials>,
  accessToken?: string
): Promise<ProviderCredentials> {
  let row: UserSettingsRow | undefined;
  if (userId) {
    try {
      const db = await getDbClient(accessToken);
      const { data } = await db
        .from("kraven_settings")
        .select(
          "provider_order, encrypted_groq_key, encrypted_openrouter_key, encrypted_gemini_key, encrypted_firecrawl_key, groq_model, openrouter_model, gemini_model"
        )
        .eq("user_id", userId)
        .maybeSingle();
      row = (data as UserSettingsRow | null) ?? undefined;
    } catch {
      row = undefined;
    }
  }

  const safeDecrypt = (enc?: string): string => {
    if (!enc) return "";
    try {
      return decryptSecret(enc);
    } catch {
      return "";
    }
  };

  const order =
    override?.order ??
    parseProviderOrder(row?.provider_order || process.env.AI_PROVIDER_ORDER);

  const keys: Record<AiProviderName, string> = {
    groq:
      override?.keys?.groq ??
      (safeDecrypt(row?.encrypted_groq_key) || process.env.GROQ_API_KEY || ""),
    openrouter:
      override?.keys?.openrouter ??
      (safeDecrypt(row?.encrypted_openrouter_key) || process.env.OPENROUTER_API_KEY || ""),
    gemini:
      override?.keys?.gemini ??
      (safeDecrypt(row?.encrypted_gemini_key) || process.env.GEMINI_API_KEY || ""),
  };

  const models: Record<AiProviderName, string> = {
    groq: override?.models?.groq || row?.groq_model || DEFAULT_MODELS.groq,
    openrouter:
      override?.models?.openrouter || row?.openrouter_model || DEFAULT_MODELS.openrouter,
    gemini: override?.models?.gemini || row?.gemini_model || DEFAULT_MODELS.gemini,
  };

  const firecrawlKey =
    override?.firecrawlKey ??
    (safeDecrypt(row?.encrypted_firecrawl_key) || process.env.FIRECRAWL_API_KEY || "");

  return { order, keys, models, firecrawlKey };
}

async function recordAiCallLog(params: {
  userId?: string;
  accessToken?: string;
  taskType: string;
  provider: string;
  model: string;
  status: "success" | "failed";
  latencyMs: number;
  fallbackFrom?: string;
  error?: string;
}): Promise<void> {
  if (!params.userId) return;
  try {
    const db = await getDbClient(params.accessToken);
    await db.from("kraven_ai_call_logs").insert({
      id: crypto.randomUUID(),
      user_id: params.userId,
      task_type: params.taskType,
      provider: params.provider,
      model: params.model,
      status: params.status,
      latency_ms: params.latencyMs,
      fallback_from: params.fallbackFrom ?? "",
      error: params.error ? redactSecrets(params.error).slice(0, 500) : "",
      created_at: new Date().toISOString(),
    });
  } catch {
    // Logging must never break AI execution.
  }
}

async function callOpenAiCompatible(params: {
  url: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  temperature: number;
  maxTokens: number;
  jsonMode?: boolean;
  extraHeaders?: Record<string, string>;
}): Promise<string> {
  const body: Record<string, unknown> = {
    model: params.model,
    messages: [
      { role: "system", content: params.systemPrompt },
      { role: "user", content: params.userPrompt },
    ],
    temperature: params.temperature,
    max_tokens: params.maxTokens,
  };
  if (params.jsonMode) {
    body.response_format = { type: "json_object" };
  }

  const res = await fetch(params.url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
      ...(params.extraHeaders ?? {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}: ${redactSecrets(errText).slice(0, 240)}`);
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = json.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error("Empty completion content returned");
  }
  return content;
}

async function callGemini(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  temperature: number;
  maxTokens: number;
  jsonMode?: boolean;
}): Promise<string> {
  const payload: Record<string, unknown> = {
    systemInstruction: { parts: [{ text: params.systemPrompt }] },
    contents: [{ role: "user", parts: [{ text: params.userPrompt }] }],
    generationConfig: {
      temperature: params.temperature,
      maxOutputTokens: params.maxTokens,
      ...(params.jsonMode ? { responseMimeType: "application/json" } : {}),
    },
  };

  const endpoints = [
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      params.model
    )}:generateContent?key=${encodeURIComponent(params.apiKey)}`,
    `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(
      params.model
    )}:generateContent?key=${encodeURIComponent(params.apiKey)}`,
  ];

  let lastError = "Gemini request failed";
  for (const endpoint of endpoints) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(25000),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        lastError = `HTTP ${res.status}: ${redactSecrets(errText).slice(0, 240)}`;
        continue;
      }
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = json.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? "")
        .join("")
        .trim();
      if (!text) {
        lastError = "Empty Gemini response";
        continue;
      }
      return text;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }
  throw new Error(lastError);
}

async function executeProvider(
  provider: AiProviderName,
  creds: ProviderCredentials,
  req: AiCompletionRequest
): Promise<{ content: string; model: string }> {
  const apiKey = creds.keys[provider];
  if (!apiKey) {
    throw new Error(`No API key configured for ${provider}`);
  }
  const temperature = req.temperature ?? 0.3;
  const maxTokens = req.maxTokens ?? 2048;

  if (provider === "groq") {
    const models = [creds.models.groq, ...GROQ_FALLBACK_MODELS].filter(
      (m, i, a) => m && a.indexOf(m) === i
    );
    let lastErr: unknown;
    for (const model of models) {
      try {
        const content = await callOpenAiCompatible({
          url: "https://api.groq.com/openai/v1/chat/completions",
          apiKey,
          model,
          systemPrompt: req.systemPrompt,
          userPrompt: req.userPrompt,
          temperature,
          maxTokens,
          jsonMode: req.jsonMode,
        });
        return { content, model };
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr;
  }

  if (provider === "openrouter") {
    const models = [creds.models.openrouter, ...OPENROUTER_FALLBACK_MODELS].filter(
      (m, i, a) => m && a.indexOf(m) === i
    );
    let lastErr: unknown;
    for (const model of models) {
      try {
        const content = await callOpenAiCompatible({
          url: "https://openrouter.ai/api/v1/chat/completions",
          apiKey,
          model,
          systemPrompt: req.systemPrompt,
          userPrompt: req.userPrompt,
          temperature,
          maxTokens,
          jsonMode: req.jsonMode && model.includes("gemini"),
          extraHeaders: {
            "HTTP-Referer": "http://localhost:3000",
            "X-Title": "InternOps",
          },
        });
        return { content, model };
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr;
  }

  const content = await callGemini({
    apiKey,
    model: creds.models.gemini,
    systemPrompt: req.systemPrompt,
    userPrompt: req.userPrompt,
    temperature,
    maxTokens,
    jsonMode: req.jsonMode,
  });
  return { content, model: creds.models.gemini };
}

export async function completeText(req: AiCompletionRequest): Promise<AiCompletionResult> {
  const creds = await getEffectiveCredentials(req.userId, req.overrideConfig, req.accessToken);
  const failovers: AiFailoverAttempt[] = [];

  for (const provider of creds.order) {
    const started = Date.now();
    try {
      const { content, model } = await executeProvider(provider, creds, req);
      const latencyMs = Date.now() - started;
      const fallbackFrom = failovers.length > 0 ? failovers[0].provider : "";
      await recordAiCallLog({
        userId: req.userId,
        accessToken: req.accessToken,
        taskType: req.taskType,
        provider,
        model,
        status: "success",
        latencyMs,
        fallbackFrom,
      });
      return { content, provider, model, latencyMs, failovers };
    } catch (err) {
      const latencyMs = Date.now() - started;
      const message = redactSecrets(err instanceof Error ? err.message : String(err));
      const model = creds.models[provider];
      failovers.push({ provider, model, error: message, latencyMs });
      await recordAiCallLog({
        userId: req.userId,
        accessToken: req.accessToken,
        taskType: req.taskType,
        provider,
        model,
        status: "failed",
        latencyMs,
        error: message,
      });
      logEvent("warn", "ai_provider_failover", {
        taskType: req.taskType,
        provider,
        model,
        error: message,
      });
    }
  }

  const summary = failovers.map((f) => `${f.provider}: ${f.error}`).join(" | ");
  throw new Error(`All configured AI providers failed (${summary})`);
}

export function extractJsonSubstring(raw: string): string {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw.trim();
  const firstBrace = candidate.indexOf("{");
  const firstBracket = candidate.indexOf("[");
  let start = -1;
  if (firstBrace !== -1 && firstBracket !== -1) {
    start = Math.min(firstBrace, firstBracket);
  } else {
    start = Math.max(firstBrace, firstBracket);
  }
  if (start === -1) return candidate;
  const openChar = candidate[start];
  const closeChar = openChar === "{" ? "}" : "]";
  const end = candidate.lastIndexOf(closeChar);
  if (end > start) {
    return candidate.slice(start, end + 1);
  }
  return candidate.slice(start);
}

export async function completeJson<TSchema extends z.ZodTypeAny>(
  req: AiCompletionRequest,
  schema: TSchema
): Promise<AiJsonResult<z.output<TSchema>>> {
  const creds = await getEffectiveCredentials(req.userId, req.overrideConfig, req.accessToken);
  const failovers: AiFailoverAttempt[] = [];

  for (const provider of creds.order) {
    const started = Date.now();
    try {
      const { content, model } = await executeProvider(provider, creds, {
        ...req,
        jsonMode: true,
        systemPrompt: `${req.systemPrompt}\n\nRespond with ONLY valid JSON matching the requested schema. No markdown prose outside JSON.`,
      });
      const jsonText = extractJsonSubstring(content);
      const parsed = schema.parse(JSON.parse(jsonText)) as z.output<TSchema>;
      const latencyMs = Date.now() - started;
      await recordAiCallLog({
        userId: req.userId,
        accessToken: req.accessToken,
        taskType: req.taskType,
        provider,
        model,
        status: "success",
        latencyMs,
        fallbackFrom: failovers.length > 0 ? failovers[0].provider : "",
      });
      return { content, data: parsed, provider, model, latencyMs, failovers };
    } catch (err) {
      const latencyMs = Date.now() - started;
      const message = redactSecrets(err instanceof Error ? err.message : String(err));
      failovers.push({
        provider,
        model: creds.models[provider],
        error: message,
        latencyMs,
      });
      await recordAiCallLog({
        userId: req.userId,
        accessToken: req.accessToken,
        taskType: req.taskType,
        provider,
        model: creds.models[provider],
        status: "failed",
        latencyMs,
        error: message,
      });
    }
  }

  const summary = failovers.map((f) => `${f.provider}: ${f.error}`).join(" | ");
  throw new Error(`All AI providers failed JSON synthesis (${summary})`);
}

export async function testAllProviders(
  userId?: string,
  accessToken?: string
): Promise<{
  providers: Array<{
    provider: AiProviderName | "firecrawl";
    ok: boolean;
    model?: string;
    latencyMs: number;
    error?: string;
  }>;
}> {
  const creds = await getEffectiveCredentials(userId, undefined, accessToken);
  const results: Array<{
    provider: AiProviderName | "firecrawl";
    ok: boolean;
    model?: string;
    latencyMs: number;
    error?: string;
  }> = [];

  for (const provider of ["groq", "openrouter", "gemini"] as AiProviderName[]) {
    const started = Date.now();
    try {
      const res = await executeProvider(provider, creds, {
        taskType: "connectivity_test",
        systemPrompt: "Reply with the exact word OK.",
        userPrompt: "Ping",
        maxTokens: 256,
        temperature: 0,
      });
      results.push({
        provider,
        ok: true,
        model: res.model,
        latencyMs: Date.now() - started,
      });
    } catch (err) {
      results.push({
        provider,
        ok: false,
        model: creds.models[provider],
        latencyMs: Date.now() - started,
        error: redactSecrets(err instanceof Error ? err.message : String(err)),
      });
    }
  }

  // Test Firecrawl key via credit usage / scrape probe
  const fcStart = Date.now();
  try {
    if (!creds.firecrawlKey) {
      throw new Error("No Firecrawl API key configured");
    }
    const res = await fetch("https://api.firecrawl.dev/v2/team/credit-usage", {
      headers: { Authorization: `Bearer ${creds.firecrawlKey}` },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new Error(`HTTP ${res.status}: ${redactSecrets(txt).slice(0, 180)}`);
    }
    results.push({
      provider: "firecrawl",
      ok: true,
      latencyMs: Date.now() - fcStart,
    });
  } catch (err) {
    results.push({
      provider: "firecrawl",
      ok: false,
      latencyMs: Date.now() - fcStart,
      error: redactSecrets(err instanceof Error ? err.message : String(err)),
    });
  }

  return { providers: results };
}
