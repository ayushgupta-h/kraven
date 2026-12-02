import fs from "node:fs";
import path from "node:path";

// Minimal .env.local loader for standalone tsx execution
const envPath = path.resolve(process.cwd(), ".env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq > 0) {
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim();
      if (!process.env[key]) process.env[key] = val;
    }
  }
}

import { completeText, testAllProviders } from "../src/lib/ai/orchestrator";

async function main() {
  process.env.DATABASE_PATH = ":memory:";
  console.log("Testing live provider connectivity...");
  const report = await testAllProviders();
  console.log(JSON.stringify(report, null, 2));

  console.log("\nTesting fallback chain (forcing primary provider key invalid)...");
  const fallbackRes = await completeText({
    taskType: "fallback_smoke_test",
    systemPrompt: "Respond concisely in 5 words or less.",
    userPrompt: "Say fallback verified.",
    maxTokens: 256,
    overrideConfig: {
      order: ["groq", "openrouter", "gemini"],
      keys: {
        groq: "invalid_test_key_force_failover",
        openrouter: process.env.OPENROUTER_API_KEY || "",
        gemini: process.env.GEMINI_API_KEY || "",
      },
    },
  });
  console.log("Fallback succeeded via:", {
    provider: fallbackRes.provider,
    model: fallbackRes.model,
    latencyMs: fallbackRes.latencyMs,
    failoverCount: fallbackRes.failovers.length,
    content: fallbackRes.content,
  });
}

main().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
