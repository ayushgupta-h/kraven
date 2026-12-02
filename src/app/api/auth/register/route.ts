import { NextResponse } from "next/server";
import { z } from "zod";
import { mapSupabaseAuthUser } from "@/lib/auth/session";
import { checkRateLimit } from "@/lib/security/rate-limiter";
import { createSupabaseServerClient } from "@/lib/supabase/server";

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

    const origin = new URL(req.url).origin;
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        data: { name: parsed.data.name },
        emailRedirectTo: `${origin}/auth/callback`,
      },
    });

    if (error) {
      const status = /already registered|already exists/i.test(error.message) ? 409 : 400;
      return NextResponse.json({ error: error.message }, { status });
    }

    if (!data.user) {
      return NextResponse.json({ error: "Registration failed" }, { status: 400 });
    }

    // Supabase returns empty identities when email confirmation is enabled and user already exists.
    if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    if (data.session) {
      const now = new Date().toISOString();
      await supabase
        .from("kraven_settings")
        .upsert(
          { user_id: data.user.id, updated_at: now },
          { onConflict: "user_id", ignoreDuplicates: true }
        );
      await supabase.from("kraven_profiles").upsert(
        {
          user_id: data.user.id,
          updated_at: now,
          target_domains_json: JSON.stringify([
            "AI/ML Engineering",
            "Generative AI",
            "Software Development",
          ]),
          target_regions_json: JSON.stringify(["India", "Remote"]),
          preferred_work_modes_json: JSON.stringify(["remote", "hybrid", "onsite"]),
          languages_json: JSON.stringify([{ language: "English", level: "Professional" }]),
        },
        { onConflict: "user_id", ignoreDuplicates: true }
      );

      return NextResponse.json(
        {
          user: mapSupabaseAuthUser(data.user),
          needsEmailConfirmation: false,
        },
        { status: 201 }
      );
    }

    return NextResponse.json(
      {
        user: mapSupabaseAuthUser(data.user),
        needsEmailConfirmation: true,
        message: "Account created! Check your email to confirm your address before signing in.",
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
