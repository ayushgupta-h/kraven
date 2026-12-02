import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { resetDbForTests, getDbClient } from "@/lib/db";
import {
  hashPassword,
  verifyPassword,
  encryptSecret,
  decryptSecret,
} from "@/lib/auth/crypto";
import { extractJsonSubstring, parseProviderOrder } from "@/lib/ai/orchestrator";
import { redactSecrets } from "@/lib/security/logger";

describe("Foundation: Crypto, DB, Logger, Orchestrator Utils", () => {
  beforeEach(() => {
    process.env.DATABASE_PATH = ":memory:";
    process.env.APP_SECRET = "test-secret-key-for-unit-tests-only-123456";
    resetDbForTests();
  });

  afterEach(() => {
    resetDbForTests();
  });

  it("hashes and verifies passwords with timing-safe comparison", () => {
    const hash = hashPassword("SuperSecurePass!99");
    expect(verifyPassword("SuperSecurePass!99", hash)).toBe(true);
    expect(verifyPassword("wrong-password", hash)).toBe(false);
    expect(verifyPassword("SuperSecurePass!99", "malformed")).toBe(false);
  });

  it("encrypts and decrypts API keys cleanly using AES-256-GCM", () => {
    const secret = "gsk_example_secret_token_12345";
    const enc = encryptSecret(secret);
    expect(enc).not.toContain(secret);
    expect(decryptSecret(enc)).toBe(secret);
  });

  it("initializes in-memory Supabase store and performs CRUD cleanly", async () => {
    const db = await getDbClient();
    const now = new Date().toISOString();
    await db.from("kraven_profiles").insert({
      user_id: "u1",
      headline: "AI Intern Candidate",
      skills_json: JSON.stringify(["Python", "TypeScript"]),
      updated_at: now,
    });
    const { data: profile } = await db
      .from("kraven_profiles")
      .select("user_id, headline")
      .eq("user_id", "u1")
      .maybeSingle();
    expect(profile).toEqual({ user_id: "u1", headline: "AI Intern Candidate" });
    expect(Object.getPrototypeOf(profile)).toBe(Object.prototype);
  });

  it("redacts API keys from logs", () => {
    const msg =
      "Failed calling Groq gsk_1234567890abcdef and OpenRouter sk-or-v1-abcdef1234567890 and Gemini AQ.Ab8RN6JjD8_qtGR and Firecrawl fc-1234567890abcdef";
    const redacted = redactSecrets(msg);
    expect(redacted).not.toContain("gsk_1234567890abcdef");
    expect(redacted).not.toContain("sk-or-v1-abcdef1234567890");
    expect(redacted).not.toContain("AQ.Ab8RN6JjD8_qtGR");
    expect(redacted).not.toContain("fc-1234567890abcdef");
  });

  it("extracts JSON from fenced markdown blocks and parses provider order", () => {
    const raw = 'Here is the output:\n```json\n{"score": 88, "fit": "Strong Fit"}\n```';
    expect(JSON.parse(extractJsonSubstring(raw))).toEqual({
      score: 88,
      fit: "Strong Fit",
    });
    expect(parseProviderOrder("openrouter, groq")).toEqual([
      "openrouter",
      "groq",
      "gemini",
    ]);
  });
});
