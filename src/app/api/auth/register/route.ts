import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { dbGet, dbRun } from "@/lib/db";
import { hashPassword } from "@/lib/auth/crypto";
import { createSessionForUser } from "@/lib/auth/session";
import { getOrCreateProfile } from "@/lib/profile/profile-service";
import { checkRateLimit } from "@/lib/security/rate-limiter";

const RegisterSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().email("Valid email required").toLowerCase(),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
});

export async function POST(req: Request) {
  try {
    const ip = req.headers.get("x-forwarded-for") || "local";
    const rl = checkRateLimit(`auth:register:${ip}`, 15, 10 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many registration attempts. Please try again later." },
        { status: 429 }
      );
    }

    const body = await req.json();
    const parsed = RegisterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input" },
        { status: 400 }
      );
    }

    const existing = dbGet<{ id: string }>(
      `SELECT id FROM users WHERE email = ?`,
      parsed.data.email
    );
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    const userId = crypto.randomUUID();
    const now = new Date().toISOString();
    const passwordHash = hashPassword(parsed.data.password);

    dbRun(
      `INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)`,
      userId,
      parsed.data.email,
      parsed.data.name,
      passwordHash,
      now
    );

    dbRun(
      `INSERT INTO user_settings (user_id, updated_at) VALUES (?, ?)`,
      userId,
      now
    );
    getOrCreateProfile(userId);

    await createSessionForUser(userId);

    return NextResponse.json(
      {
        user: {
          id: userId,
          email: parsed.data.email,
          name: parsed.data.name,
          createdAt: now,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Registration failed" },
      { status: 500 }
    );
  }
}
