import { NextResponse } from "next/server";
import { z } from "zod";
import { mapSupabaseAuthUser } from "@/lib/auth/session";
import { checkRateLimit } from "@/lib/security/rate-limiter";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const LoginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1),
});

export async function POST(req: Request) {
  try {
    const ip = req.headers.get("x-forwarded-for") || "local";
    const rl = checkRateLimit(`auth:login:${ip}`, 25, 10 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many login attempts. Please wait a few minutes." },
        { status: 429 }
      );
    }

    const body = await req.json();
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    });

    if (error || !data.user) {
      const msg = error?.message || "Invalid email or password.";
      const status = /confirm/i.test(msg) ? 403 : 401;
      return NextResponse.json({ error: msg }, { status });
    }

    const userId = data.user.id;
    const now = new Date().toISOString();
    await supabase
      .from("kraven_settings")
      .upsert({ user_id: userId, updated_at: now }, { onConflict: "user_id", ignoreDuplicates: true });

    return NextResponse.json({
      user: mapSupabaseAuthUser(data.user),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Login failed" },
      { status: 500 }
    );
  }
}
