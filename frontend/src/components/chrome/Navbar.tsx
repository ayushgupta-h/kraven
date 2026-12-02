import { Link, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Briefcase,
  Compass,
  GraduationCap,
  LogOut,
  Menu,
  Settings,
  X,
} from "lucide-react";
import { usePlatformMode } from "@/components/chrome/PlatformModeProvider";
import { apiFetch } from "@/lib/api";
import { supabase } from "@/lib/supabase";

const APP_LINKS = [
  { name: "Dashboard", href: "/dashboard" },
  { name: "Discover", href: "/discover" },
  { name: "Profile", href: "/profile" },
  { name: "Assistant", href: "/assistant" },
  { name: "Interview", href: "/interview" },
  { name: "Tracker", href: "/tracker" },
  { name: "Roadmap", href: "/roadmap" },
];

export function Navbar() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { mode, setMode, isJobsMode } = usePlatformMode();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [user, setUser] = useState<{ id: string; name: string; email: string } | null>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 28);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    let active = true;
    const syncUser = async () => {
      try {
        const res = await apiFetch("/api/auth/me");
        const data = res.ok ? await res.json() : { user: null };
        if (active) setUser(data.user ?? null);
      } catch {
        if (active) setUser(null);
      }
    };
    void syncUser();

    const { data: sub } = supabase.auth.onAuthStateChange(() => {
      void syncUser();
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [pathname]);

  const handleLogout = async () => {
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    await supabase.auth.signOut().catch(() => null);
    setUser(null);
    setMenuOpen(false);
    navigate("/auth");
  };

  return (
    <header className="fixed top-0 left-0 w-full z-50 px-4 sm:px-6 pt-3.5 transition-all duration-300 no-print">
      <nav
        className={`max-w-7xl mx-auto flex items-center justify-between gap-3 px-4 sm:px-5 py-2.5 rounded-2xl border transition-all duration-400 ${
          scrolled || pathname !== "/"
            ? "bg-[#0C0C10]/85 backdrop-blur-xl border-white/[0.08] shadow-[0_12px_36px_-12px_rgba(0,0,0,0.8)]"
            : "bg-[#0C0C10]/45 backdrop-blur-md border-white/[0.06]"
        }`}
      >
        <Link to={user ? "/dashboard" : "/"} className="flex items-center gap-2.5 group shrink-0">
          <div
            className={`w-8 h-8 rounded-xl flex items-center justify-center border transition-all duration-300 ${
              isJobsMode
                ? "bg-amber-500/15 border-amber-400/40 text-amber-300"
                : "bg-indigo-500/15 border-indigo-400/40 text-indigo-300"
            }`}
          >
            <Compass className="w-4 h-4 transition-transform duration-300 group-hover:rotate-45" />
          </div>
          <span className="font-display font-bold text-sm tracking-tight text-white">
            {isJobsMode ? (
              <>
                Job<span className="text-amber-400">Ops</span>
              </>
            ) : (
              <>
                Intern<span className="text-indigo-400">Ops</span>
              </>
            )}
          </span>
        </Link>

        <div
          role="group"
          aria-label="Platform opportunity mode"
          className="relative flex items-center p-1 rounded-xl bg-white/[0.04] border border-white/[0.08] shrink-0"
        >
          <button
            type="button"
            onClick={() => setMode("internship")}
            aria-pressed={mode === "internship"}
            className={`relative z-10 px-2.5 sm:px-3 py-1 rounded-lg text-[11px] font-display font-medium transition-colors flex items-center gap-1.5 ${
              mode === "internship" ? "text-white" : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {mode === "internship" && (
              <motion.span
                layoutId="platform-mode-pill"
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-lg bg-indigo-500/25 border border-indigo-400/40 -z-10"
              />
            )}
            <GraduationCap className="w-3.5 h-3.5 text-indigo-300" />
            <span>Internships</span>
          </button>
          <button
            type="button"
            onClick={() => setMode("job")}
            aria-pressed={mode === "job"}
            className={`relative z-10 px-2.5 sm:px-3 py-1 rounded-lg text-[11px] font-display font-medium transition-colors flex items-center gap-1.5 ${
              mode === "job" ? "text-amber-200" : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {mode === "job" && (
              <motion.span
                layoutId="platform-mode-pill"
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-lg bg-amber-500/20 border border-amber-400/40 -z-10"
              />
            )}
            <Briefcase className="w-3.5 h-3.5 text-amber-300" />
            <span>Jobs Only</span>
          </button>
        </div>

        {user ? (
          <div className="hidden lg:flex items-center gap-1">
            {APP_LINKS.map((link) => {
              const active = pathname === link.href || pathname.startsWith(`${link.href}/`);
              return (
                <Link
                  key={link.href}
                  to={link.href}
                  className={`relative px-3 py-1.5 rounded-lg text-xs font-display font-medium transition-colors ${
                    active ? "text-white" : "text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="navbar-active-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-lg bg-white/[0.08] border border-white/[0.08] -z-10"
                    />
                  )}
                  {link.name}
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="hidden md:flex items-center gap-6">
            {[
              { name: "Features", href: "/#capabilities" },
              { name: "Workflow", href: "/#pipeline" },
              { name: "Architecture", href: "/#architecture" },
            ].map((item) => (
              <a
                key={item.name}
                href={item.href}
                className="text-xs font-display font-medium text-zinc-400 hover:text-white transition-colors"
              >
                {item.name}
              </a>
            ))}
          </div>
        )}

        <div className="hidden md:flex items-center gap-2 shrink-0">
          {user ? (
            <>
              <Link
                to="/settings"
                aria-label="Settings"
                className={`p-2 rounded-xl border transition-colors ${
                  pathname === "/settings"
                    ? "border-indigo-400/50 text-indigo-300 bg-indigo-500/15"
                    : "border-white/10 text-zinc-400 hover:text-white hover:bg-white/[0.06]"
                }`}
              >
                <Settings className="w-4 h-4" />
              </Link>
              <button onClick={handleLogout} className="btn-secondary py-2 px-3.5 text-xs">
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </>
          ) : (
            <Link to="/auth" className="btn-primary py-2 px-4 text-xs">
              <span>Open Workspace</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>

        <button
          onClick={() => setMenuOpen((v) => !v)}
          className="lg:hidden p-2 rounded-xl border border-white/10 text-zinc-300 hover:text-white hover:bg-white/[0.06] transition-colors"
          aria-label="Toggle Navigation Menu"
        >
          {menuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
        </button>
      </nav>

      <AnimatePresence>
        {menuOpen && (
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="mt-2.5 mx-auto max-w-7xl bg-[#121216]/95 border border-white/10 shadow-glass-md rounded-2xl p-4 lg:hidden backdrop-blur-xl"
          >
            <div className="flex flex-col gap-1">
              {(user
                ? [...APP_LINKS, { name: "Settings", href: "/settings" }]
                : [
                    { name: "Features", href: "/#capabilities" },
                    { name: "Workflow", href: "/#pipeline" },
                    { name: "Architecture", href: "/#architecture" },
                    { name: "Sign In / Register", href: "/auth" },
                  ]
              ).map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    to={item.href}
                    onClick={() => setMenuOpen(false)}
                    className={`px-3.5 py-2.5 rounded-xl text-xs font-display font-medium transition-colors ${
                      active
                        ? "bg-indigo-500/15 text-white border border-indigo-400/30"
                        : "text-zinc-300 hover:bg-white/[0.05] hover:text-white"
                    }`}
                  >
                    {item.name}
                  </Link>
                );
              })}
              {user && (
                <button
                  onClick={handleLogout}
                  className="mt-2 btn-secondary w-full justify-center py-2.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out ({user.name})
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
