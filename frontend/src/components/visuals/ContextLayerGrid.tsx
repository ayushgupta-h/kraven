import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { useState } from "react";
import {
  ArrowRight,
  Bot,
  Briefcase,
  Code2,
  Cpu,
  Database,
  FileSpreadsheet,
  FileText,
  GitBranch,
  Globe2,
  Layers,
  Lock,
  MessageSquare,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  Terminal,
  TrendingUp,
  UserCheck,
  Zap,
} from "lucide-react";

const ACCORDION_ITEMS = [
  {
    id: 0,
    title: "Turn every job posting into rich context",
    highlight: [0, 1, 2, 5, 6],
  },
  {
    id: 1,
    title: "Stop checking scattered portals manually",
    highlight: [3, 4, 8, 9, 13],
  },
  {
    id: 2,
    title: "Bring verified profile context to your AI tools",
    highlight: [7, 10, 11, 12, 16],
  },
  {
    id: 3,
    title: "Sync directly into your application tracker",
    highlight: [14, 15, 17, 18, 19],
  },
];

const GRID_TILES = [
  { label: "Greenhouse", Icon: Layers },
  { label: "Lever", Icon: Briefcase },
  { label: "Ashby", Icon: Target },
  { label: "Remotive", Icon: Globe2 },
  { label: "Arbeitnow", Icon: Zap },
  { label: "Firecrawl", Icon: Search },
  { label: "Groq", Icon: Cpu },
  { label: "Gemini", Icon: Sparkles },
  { label: "OpenRouter", Icon: Bot },
  { label: "Supabase", Icon: Database },
  { label: "FastAPI", Icon: Terminal },
  { label: "Python", Icon: Code2 },
  { label: "GitHub", Icon: GitBranch },
  { label: "Robots.txt", Icon: ShieldCheck },
  { label: "PDF Parser", Icon: FileText },
  { label: "Excel", Icon: FileSpreadsheet },
  { label: "Fit Score", Icon: TrendingUp },
  { label: "Interviews", Icon: MessageSquare },
  { label: "Auth Gate", Icon: UserCheck },
  { label: "Key Vault", Icon: Lock },
];

export function ContextLayerGrid() {
  const [activeIndex, setActiveIndex] = useState(0);
  const activeSet = new Set(ACCORDION_ITEMS[activeIndex].highlight);

  return (
    <section
      id="context-layer"
      className="py-24 sm:py-32 px-4 sm:px-8 max-w-7xl mx-auto border-t border-white/[0.08]"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-center">
        {/* Left Copy + Interactive Rows */}
        <div className="lg:col-span-6">
          <h2 className="text-4xl sm:text-5xl lg:text-[54px] font-display font-bold tracking-[-0.035em] leading-[1.06] text-white">
            Build your AI-first{" "}
            <span className="block sm:inline">career context</span>{" "}
            <motion.span
              aria-hidden="true"
              animate={{ rotate: [0, -8, 6, 0] }}
              transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
              className="inline-flex align-middle mx-1 w-11 h-11 rounded-xl border border-white/20 bg-gradient-to-br from-[#2055FF] to-[#111217] items-center justify-center shadow-[0_8px_24px_rgba(32,85,255,0.4)]"
            >
              <Search className="w-5 h-5 text-white" />
            </motion.span>{" "}
            layer
          </h2>

          <p className="mt-5 text-sm sm:text-base text-zinc-400 leading-relaxed max-w-lg">
            From Greenhouse and Ashby feeds to your uploaded PDF/DOCX resume, InternOps runs pre-apply analysis on every opportunity and turns it into a searchable career system of record.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link to="/auth" className="btn-primary px-5 py-2.5">
              Launch Workspace
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link to="/discover" className="btn-secondary px-5 py-2.5">
              Explore Discovery
            </Link>
          </div>

          <div className="mt-10 divide-y divide-white/[0.08] border-y border-white/[0.08]">
            {ACCORDION_ITEMS.map((item, idx) => {
              const isActive = activeIndex === idx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => setActiveIndex(idx)}
                  className="w-full py-4 text-left flex items-center justify-between gap-4 group transition-colors"
                >
                  <span
                    className={`text-sm sm:text-base font-display font-semibold transition-colors ${
                      isActive ? "text-white" : "text-zinc-500 group-hover:text-zinc-300"
                    }`}
                  >
                    {item.title}
                  </span>
                  <span
                    className={`w-2 h-2 rounded-full transition-all ${
                      isActive
                        ? "bg-[#2055FF] scale-110 shadow-[0_0_10px_rgba(32,85,255,0.9)]"
                        : "bg-zinc-700"
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* Right 5x4 App Integration Tile Grid */}
        <div className="lg:col-span-6">
          <div className="relative p-4 sm:p-6">
            <div className="grid grid-cols-4 sm:grid-cols-5 gap-3 sm:gap-3.5 [mask-image:radial-gradient(ellipse_92%_92%_at_50%_50%,#000_60%,transparent_100%)]">
              {GRID_TILES.map(({ label, Icon }, idx) => {
                const lit = activeSet.has(idx);
                return (
                  <motion.div
                    key={label}
                    animate={{
                      scale: lit ? 1.04 : 1,
                      borderColor: lit
                        ? "rgba(59, 130, 246, 0.7)"
                        : "rgba(255, 255, 255, 0.08)",
                    }}
                    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                    className={`aspect-square rounded-2xl border flex flex-col items-center justify-center gap-1.5 p-2 select-none ${
                      lit
                        ? "bg-[#2055FF]/20 shadow-[0_0_24px_rgba(32,85,255,0.3)]"
                        : "bg-[#0F1117]"
                    }`}
                  >
                    <Icon
                      className={`w-5 h-5 sm:w-6 sm:h-6 transition-colors ${
                        lit ? "text-[#60A5FA]" : "text-zinc-400"
                      }`}
                    />
                    <span className="text-[9px] font-mono text-zinc-500 truncate max-w-full">
                      {label}
                    </span>
                  </motion.div>
                );
              })}
            </div>

            <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-white/[0.08]">
              <p className="text-xs text-zinc-400 leading-relaxed max-w-sm">
                Connect ATS job boards, Firecrawl search, Groq/Gemini inference, and Supabase RLS persistence inside one pipeline.
              </p>
              <Link
                to="/discover"
                className="text-xs font-display font-semibold text-white hover:text-[#60A5FA] inline-flex items-center gap-1 shrink-0 transition-colors"
              >
                Explore integrations <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
