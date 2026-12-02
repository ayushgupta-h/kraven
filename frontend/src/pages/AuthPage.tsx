import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, Lock, Mail, Sparkles, User } from "lucide-react";
import { AmbientBackdrop } from "@/components/chrome/AmbientBackdrop";
import { apiFetch } from "@/lib/api";
import { supabase } from "@/lib/supabase";

export default function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "register">("register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const errParam = params.get("error_description") || params.get("error");
    if (errParam) {
      setError(
        errParam === "auth_callback_failed"
          ? "Google authentication could not be completed. Please try again."
          : errParam
      );
    }
  }, []);

  const handleGoogleAuth = async () => {
    setError("");
    setNotice("");
    setGoogleLoading(true);
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (oauthError) {
        setError(oauthError.message || "Unable to start Google sign-in.");
        setGoogleLoading(false);
      }
    } catch {
      setError("Network error while starting Google sign-in.");
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);
    try {
      const endpoint = mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const payload =
        mode === "register"
          ? { name, email, password, redirectTo: `${window.location.origin}/auth/callback` }
          : { email, password };
      const res = await apiFetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Authentication failed");
        setLoading(false);
        return;
      }
      if (data.session?.access_token && data.session?.refresh_token) {
        await supabase.auth.setSession({
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
        });
      }
      if (data.needsEmailConfirmation) {
        setNotice(
          data.message ||
            "Account created! Please check your email to confirm your address before signing in."
        );
        setLoading(false);
        return;
      }
      navigate("/dashboard");
    } catch {
      setError("Network error while authenticating.");
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-[#09090B] flex items-center justify-center px-4 pt-28 pb-16 overflow-hidden">
      <AmbientBackdrop />
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 w-full max-w-md glass-card p-8 border border-white/[0.1]"
      >
        <div className="text-center mb-7">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/15 border border-indigo-400/25 text-[11px] font-mono text-indigo-300 mb-4">
            <Sparkles className="w-3.5 h-3.5" /> Workspace Access
          </span>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-white tracking-tight">
            {mode === "register" ? "Create your workspace" : "Welcome back"}
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-2 leading-relaxed">
            Encrypted storage for your resume, discovered roles, match reports, and mock interviews.
          </p>
        </div>

        <div className="relative grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/[0.07] mb-6">
          {(["register", "login"] as const).map((tab) => {
            const active = mode === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setMode(tab);
                  setError("");
                  setNotice("");
                }}
                className={`relative z-10 py-2 rounded-lg text-xs font-display font-semibold transition-colors ${
                  active ? "text-white" : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="auth-mode-tab"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-indigo-500/25 border border-indigo-400/40 -z-10"
                  />
                )}
                {tab === "register" ? "Create Account" : "Sign In"}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleGoogleAuth}
          disabled={loading || googleLoading}
          className="w-full py-2.5 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.12] hover:border-white/[0.2] text-sm font-display font-medium text-white flex items-center justify-center gap-2.5 transition-all disabled:opacity-50 disabled:cursor-not-allowed mb-5"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.08.72-2.46 1.15-4.22 1.15-3.24 0-5.99-2.19-6.97-5.14H1.03v3.14C3.04 21.14 7.21 24 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.03 14c-.25-.72-.39-1.49-.39-2.29s.14-1.57.39-2.29V6.28H1.03A11.97 11.97 0 0 0 0 11.71c0 1.93.46 3.76 1.03 5.43L5.03 14Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.58c1.79 0 3.4.62 4.67 1.83l3.5-3.5C18.07.98 15.3 0 12 0 7.21 0 3.04 2.86 1.03 6.28l4 3.14C6.01 6.77 8.76 4.58 12 4.58Z"
            />
          </svg>
          <span>{googleLoading ? "Connecting to Google..." : "Continue with Google"}</span>
        </button>

        <div className="relative flex items-center gap-3 mb-5">
          <div className="h-px flex-1 bg-white/[0.08]" />
          <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
            or continue with email
          </span>
          <div className="h-px flex-1 bg-white/[0.08]" />
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {mode === "register" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-mono text-zinc-400">Full Name</label>
              <div className="relative">
                <User className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Sharma"
                  className="glass-input w-full pl-10 text-sm"
                />
              </div>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-mono text-zinc-400">Email Address</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@university.edu"
                className="glass-input w-full pl-10 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-mono text-zinc-400">
              Password (minimum 8 characters)
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="glass-input w-full pl-10 text-sm"
              />
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-mono text-rose-300">
              {error}
            </div>
          )}

          {notice && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs font-mono text-emerald-300">
              {notice}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || googleLoading}
            className="mt-2 btn-primary w-full py-3 text-sm"
          >
            <span>
              {loading
                ? "Authenticating..."
                : mode === "register"
                ? "Launch Workspace"
                : "Sign In"}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </motion.div>
    </div>
  );
}
