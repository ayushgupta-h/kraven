import { Link } from "react-router-dom";
import { ArrowRight, KeyRound, Lock, ShieldCheck, Users } from "lucide-react";

export function ScaleBentoGrid() {
  return (
    <section className="py-24 sm:py-32 px-4 sm:px-8 max-w-7xl mx-auto border-t border-white/[0.08]">
      <div className="max-w-3xl mb-12">
        <h2 className="text-4xl sm:text-5xl lg:text-6xl font-display font-bold tracking-[-0.035em] leading-[1.06] text-white">
          Bring verified career context at scale
        </h2>
        <p className="mt-4 text-sm sm:text-base text-zinc-400 leading-relaxed max-w-2xl">
          Run AI matching and resume generation without sacrificing security or privacy. Enforce Postgres Row-Level Security, strip untrusted posting injections, and encrypt your personal API keys.
        </p>
        <div className="mt-7 flex flex-wrap items-center gap-3">
          <Link to="/auth" className="btn-primary px-5 py-2.5">
            Launch Workspace <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <Link to="/settings" className="btn-secondary px-5 py-2.5">
            Configure API Keys
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Card 1 */}
        <div className="glass-card p-6 flex flex-col justify-between">
          <div className="rounded-lg border border-white/[0.08] bg-black p-4 mb-6 space-y-3">
            <div className="flex items-center justify-between text-[11px] font-mono">
              <span className="text-zinc-400 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#3B82F6]" /> Workspace Mode
              </span>
              <span className="px-2 py-0.5 rounded bg-[#2055FF]/20 text-blue-300 text-[10px]">
                RLS Active
              </span>
            </div>
            <div className="rounded bg-[#0F1117] border border-white/[0.07] px-3 py-2 text-xs font-mono text-zinc-300">
              Internships Track <span className="text-zinc-500">• isolated rows</span>
            </div>
            <div className="rounded bg-[#0F1117] border border-white/[0.07] px-3 py-2 text-xs font-mono text-amber-300">
              Full-Time Jobs Track <span className="text-zinc-500">• separate board</span>
            </div>
          </div>
          <div>
            <h3 className="text-base font-display font-bold text-white mb-1.5">
              Isolated multi-track workspace
            </h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Separate internship hunts from full-time searches cleanly while Postgres Row-Level Security isolates every user profile, match report, and document.
            </p>
          </div>
        </div>

        {/* Card 2: Built-in Privacy / Sanitization */}
        <div className="glass-card p-6 flex flex-col justify-between">
          <div className="rounded-lg border border-white/[0.08] bg-black p-4 mb-6 space-y-3">
            <div className="flex items-center justify-between text-[11px] font-mono">
              <span className="text-zinc-400 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Posting Guard
              </span>
              <span className="text-[10px] text-emerald-300">RFC 9309</span>
            </div>
            <div className="text-xs text-zinc-300 leading-relaxed space-y-1.5">
              <div>Role description scanned from Greenhouse.</div>
              <div className="inline-block px-2 py-0.5 rounded bg-white/10 backdrop-blur text-[10px] font-mono text-zinc-300">
                [Hidden prompt injection stripped]
              </div>
              <div className="inline-block ml-1 px-2 py-0.5 rounded bg-white/10 backdrop-blur text-[10px] font-mono text-zinc-300">
                [Formula cells neutralized]
              </div>
            </div>
          </div>
          <div>
            <h3 className="text-base font-display font-bold text-white mb-1.5">
              Built-in posting sanitization
            </h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Removes hidden HTML blocks, invisible Unicode smuggling, and untrusted instructions before any posting ever reaches an LLM prompt or Excel sheet.
            </p>
          </div>
        </div>

        {/* Card 3: Encrypted Multi-LLM Standards */}
        <div className="glass-card p-6 flex flex-col justify-between">
          <div className="rounded-lg border border-white/[0.08] bg-black p-4 mb-6 space-y-2.5 font-mono text-[11px]">
            <div className="flex items-center justify-between text-zinc-400 mb-1">
              <span className="flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-[#60A5FA]" /> AI Failover Chain
              </span>
              <Lock className="w-3.5 h-3.5 text-zinc-500" />
            </div>
            {[
              { name: "Groq Inference", tag: "AES-256-GCM" },
              { name: "OpenRouter Free", tag: "Auto-Failover" },
              { name: "Gemini 2.5 Flash", tag: "Schema-Verified" },
            ].map((item) => (
              <div
                key={item.name}
                className="flex items-center justify-between rounded bg-[#0F1117] border border-white/[0.07] px-3 py-1.5"
              >
                <span className="text-zinc-200">{item.name}</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#2055FF]/20 text-blue-300">
                  {item.tag}
                </span>
              </div>
            ))}
          </div>
          <div>
            <h3 className="text-base font-display font-bold text-white mb-1.5">
              Encrypted provider standards
            </h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Store your Groq, OpenRouter, Gemini, and Firecrawl credentials encrypted at rest with automatic latency-logged failover across models.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
