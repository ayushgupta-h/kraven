import { NextResponse } from "next/server";
import { ensureUserWorkspaceDefaults } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function resolveRedirectOrigin(request: Request, fallbackOrigin: string): string {
  if (process.env.NODE_ENV === "development") {
    return fallbackOrigin;
  }
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  if (forwardedHost) {
    return `https://${forwardedHost}`;
  }
  return fallbackOrigin;
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/dashboard";
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
  const redirectOrigin = resolveRedirectOrigin(request, origin);

  if (code) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const userId =
        data.session?.user?.id ?? (await supabase.auth.getUser()).data.user?.id;
      if (userId) {
        await ensureUserWorkspaceDefaults(supabase, userId);
      }
      return NextResponse.redirect(`${redirectOrigin}${safeNext}`);
    }
  }

  const providerError =
    searchParams.get("error_description") ||
    searchParams.get("error") ||
    "auth_callback_failed";
  return NextResponse.redirect(
    `${redirectOrigin}/auth?error=${encodeURIComponent(providerError)}`
  );
}
