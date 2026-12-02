import type { AuthError } from "@supabase/supabase-js";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { AmbientBackdrop } from "@/components/chrome/AmbientBackdrop";
import { apiFetch } from "@/lib/api";
import { supabase } from "@/lib/supabase";

// Prevent React StrictMode / double-mounts from consuming the single-use PKCE verifier twice.
const pendingExchanges = new Map<string, Promise<AuthError | null>>();

function exchangeCodeOnce(code: string): Promise<AuthError | null> {
  const existing = pendingExchanges.get(code);
  if (existing) return existing;

  const promise = supabase.auth
    .exchangeCodeForSession(code)
    .then(({ error }) => error)
    .catch((err: unknown) =>
      ({ message: err instanceof Error ? err.message : "auth_callback_failed" } as AuthError)
    );

  pendingExchanges.set(code, promise);
  return promise;
}

export default function AuthCallbackPage() {
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;

    const finalize = async () => {
      const params = new URLSearchParams(window.location.search);
      const errMsg = params.get("error_description") || params.get("error");
      if (errMsg) {
        if (!cancelled) {
          navigate(`/auth?error=${encodeURIComponent(errMsg)}`, { replace: true });
        }
        return;
      }

      const code = params.get("code");
      if (code) {
        const exchangeError = await exchangeCodeOnce(code);
        const {
          data: { session: postExchangeSession },
        } = await supabase.auth.getSession();

        if (exchangeError && !postExchangeSession) {
          if (!cancelled) {
            navigate(
              `/auth?error=${encodeURIComponent(exchangeError.message || "auth_callback_failed")}`,
              { replace: true }
            );
          }
          return;
        }
      } else if (window.location.hash.includes("access_token=")) {
        const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
        const access_token = hashParams.get("access_token");
        const refresh_token = hashParams.get("refresh_token");
        if (access_token && refresh_token) {
          await supabase.auth.setSession({ access_token, refresh_token });
        }
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        if (!cancelled) {
          navigate("/auth?error=auth_callback_failed", { replace: true });
        }
        return;
      }

      await apiFetch("/api/auth/bootstrap", { method: "POST" }).catch(() => null);

      const next = params.get("next") ?? "/dashboard";
      const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
      if (!cancelled) {
        navigate(safeNext, { replace: true });
      }
    };

    void finalize();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  return (
    <div className="relative min-h-screen bg-[#09090B] flex items-center justify-center px-4">
      <AmbientBackdrop />
      <div className="relative z-10 glass-card p-8 border border-white/[0.1] text-center max-w-sm w-full">
        <div className="w-8 h-8 mx-auto mb-4 rounded-full border-2 border-indigo-400 border-t-transparent animate-spin" />
        <h1 className="text-base font-display font-semibold text-white">Completing sign-in...</h1>
        <p className="text-xs font-mono text-zinc-400 mt-1.5">
          Initializing your Supabase workspace session.
        </p>
      </div>
    </div>
  );
}
