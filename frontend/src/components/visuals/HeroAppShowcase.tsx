import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { useRef, useState } from "react";
import { CheckCircle2, FileText, Globe2, Sparkles, Tag } from "lucide-react";

const TIMELINE_DOTS: Array<{
  month: string;
  dots: Array<"cobalt" | "amber" | "violet" | "slate">;
}> = [
  { month: "May", dots: ["slate", "cobalt"] },
  { month: "Jun", dots: ["cobalt", "amber", "violet", "cobalt"] },
  { month: "Jul", dots: ["amber", "cobalt", "slate", "violet", "cobalt"] },
  { month: "Aug", dots: ["violet", "cobalt", "amber", "cobalt", "slate", "cobalt"] },
  { month: "Sep", dots: ["cobalt", "amber", "cobalt", "violet"] },
  { month: "Oct", dots: ["slate", "cobalt", "cobalt", "amber"] },
  { month: "Nov", dots: ["cobalt", "violet", "cobalt", "cobalt"] },
  { month: "Dec", dots: ["amber", "cobalt", "slate"] },
];

const DOT_CLASS: Record<"cobalt" | "amber" | "violet" | "slate", string> = {
  cobalt: "bg-[#2055FF] shadow-[0_0_8px_rgba(32,85,255,0.75)]",
  amber: "bg-amber-400",
  violet: "bg-indigo-400",
  slate: "bg-zinc-600",
};

export function HeroAppShowcase() {
  const containerRef = useRef<HTMLDivElement>(null);
  const prefersReduced = useReducedMotion();
  const [activeTab, setActiveTab] = useState<"opportunities" | "evidence">("opportunities");

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start end", "center center"],
  });

  const frameRotateX = useTransform(scrollYProgress, [0, 1], prefersReduced ? [0, 0] : [7, 0]);
  const frameScale = useTransform(scrollYProgress, [0, 1], prefersReduced ? [1, 1] : [0.96, 1]);
  const frameY = useTransform(scrollYProgress, [0, 1], prefersReduced ? [0, 0] : [26, 0]);
  const twinY = useTransform(scrollYProgress, [0, 1], prefersReduced ? [0, 0] : [36, -18]);

  return (
    <div ref={containerRef} className="relative mx-auto mt-14 max-w-6xl [perspective:1400px]">
      <motion.div
        style={{
          rotateX: frameRotateX,
          scale: frameScale,
          y: frameY,
          transformStyle: "preserve-3d",
        }}
        className="relative rounded-xl border border-white/[0.1] bg-[#0B0C10] shadow-[0_36px_90px_-24px_rgba(0,0,0,0.95)] overflow-hidden will-change-transform"
      >
        {/* Top Browser Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-white/[0.08] bg-[#08090C]">
          <div className="flex items-center gap-3">
            <div className="w-5 h-5 rounded bg-[#2055FF] flex items-center justify-center text-[10px] font-mono font-bold text-white">
              K
            </div>
            <span className="text-xs font-display font-semibold text-white">
              InternOps Opportunity Intelligence
            </span>
          </div>

          <div className="flex items-center gap-1 rounded-md bg-black/70 p-0.5 border border-white/[0.08]">
            {(["opportunities", "evidence"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`px-3 py-1 rounded text-[11px] font-mono capitalize transition-colors ${
                  activeTab === tab
                    ? "bg-[#181A22] text-white border border-white/10"
                    : "text-zinc-500 hover:text-zinc-200"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <span className="hidden sm:inline-flex items-center gap-1.5 text-[10px] font-mono text-zinc-400">
            <span className="w-1.5 h-1.5 rounded-full bg-[#2055FF] animate-pulse" />
            Synced 6 live sources
          </span>
        </div>

        {/* 2-Column Main Workbench Body */}
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Left Activity & Featured Role */}
          <div className="lg:col-span-7 p-5 sm:p-6 border-b lg:border-b-0 lg:border-r border-white/[0.08] bg-dot-matrix bg-[#0B0C10]">
            <div className="relative rounded-lg border border-white/[0.08] bg-black/80 p-4 mb-5">
              {/* Floating Tooltip Callout */}
              <div className="mb-4 inline-flex items-center gap-2 rounded-md border border-white/15 bg-[#11131A] px-3 py-2 shadow-glass-sm">
                <span className="w-2 h-2 rounded-full bg-[#2055FF]" />
                <span className="text-[11px] font-sans text-zinc-200">
                  Synced <strong className="text-white">Generative AI Intern</strong> across ATS feeds
                </span>
              </div>

              {/* Multi-column Dot-Matrix Timeline */}
              <div className="grid grid-cols-8 gap-2 items-end h-28 pt-2">
                {TIMELINE_DOTS.map((col) => (
                  <div key={col.month} className="flex flex-col items-center justify-end gap-1.5">
                    <div className="flex flex-col-reverse gap-1.5 items-center">
                      {col.dots.map((tone, i) => (
                        <span
                          key={i}
                          className={`w-2 h-2 rounded-full ${DOT_CLASS[tone]}`}
                        />
                      ))}
                    </div>
                    <span className="text-[9px] font-mono text-zinc-500 pt-1">{col.month}</span>
                  </div>
                ))}
              </div>
            </div>

            {activeTab === "opportunities" ? (
              <div className="rounded-lg border border-white/[0.09] bg-[#0F1117] p-4">
                <h3 className="text-base font-display font-semibold text-white">
                  Build production RAG &amp; agent evaluation pipelines
                </h3>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded bg-amber-500/15 border border-amber-400/30 px-2 py-0.5 text-[10px] font-mono text-amber-300">
                    Active role
                  </span>
                  <span className="text-[11px] font-mono text-zinc-400">FIT-91</span>
                  <span className="inline-flex items-center gap-1 rounded bg-[#2055FF] px-2.5 py-0.5 text-[10px] font-mono font-medium text-white">
                    Scoring ▸
                  </span>
                </div>
                <div className="mt-4 pt-3 border-t border-white/[0.07] flex flex-wrap items-center gap-4 text-[11px] font-mono text-zinc-400">
                  <span className="inline-flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-[#3B82F6]" />
                    Skills 14/16
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Globe2 className="w-3.5 h-3.5 text-emerald-400" />
                    Sources 6
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-zinc-300" />
                    Gates PASS
                  </span>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-white/[0.09] bg-[#0F1117] p-4 space-y-2.5">
                <div className="text-[11px] font-mono text-[#60A5FA] uppercase tracking-wider">
                  Verified Evidence Snapshot
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Posting sanitized against hidden prompt injections (`clean`), RFC 9309 `robots.txt` allowed, deduplicated via canonical job key.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {["PyTorch", "FastAPI", "RAG", "TypeScript", "Docker"].map((s) => (
                    <span
                      key={s}
                      className="px-2 py-0.5 rounded bg-black border border-white/10 text-[10px] font-mono text-zinc-300"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right Metadata Inspector Column */}
          <div className="lg:col-span-5 p-5 sm:p-6 bg-[#08090C] flex flex-col justify-between">
            <div>
              <div className="text-[11px] font-mono text-zinc-400 mb-4 flex items-center justify-between">
                <span>Role fit evaluation</span>
                <span className="text-[#60A5FA]">Greenhouse ATS</span>
              </div>

              <div className="space-y-3 text-xs font-mono">
                {[
                  { label: "Status", value: "In progress", dot: "bg-amber-400" },
                  { label: "Eligibility", value: "PASS (Work Rights Verified)", dot: "bg-emerald-400" },
                  { label: "Priority", value: "High Fit (91/100)", dot: "bg-[#2055FF]" },
                  { label: "Work Mode", value: "Hybrid • San Francisco / Remote", dot: "bg-zinc-400" },
                  { label: "Resume ATS", value: "94% keyword coverage", dot: "bg-[#3B82F6]" },
                ].map((row) => (
                  <div
                    key={row.label}
                    className="flex items-center justify-between py-2 border-b border-white/[0.06]"
                  >
                    <span className="text-zinc-500">{row.label}</span>
                    <span className="inline-flex items-center gap-2 text-zinc-200">
                      <span className={`w-1.5 h-1.5 rounded-full ${row.dot}`} />
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-6 flex items-center gap-2 text-[11px] font-mono text-zinc-500">
              <Tag className="w-3.5 h-3.5 text-[#3B82F6]" />
              Canonical key matched • Ready for Application Studio
            </div>
          </div>
        </div>
      </motion.div>

      {/* Overlapping Floating Foreground Panel ("Career Intelligence Twin") */}
      <motion.div
        style={{ y: twinY }}
        className="mt-4 lg:mt-0 lg:w-[370px] lg:absolute lg:right-6 lg:bottom-6 rounded-xl border border-white/15 bg-[#12141C]/95 backdrop-blur-xl p-5 shadow-[0_24px_60px_-15px_rgba(0,0,0,0.95)] will-change-transform"
      >
        <div className="flex items-center justify-between pb-3 mb-3.5 border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <span className="w-5 h-5 rounded-md bg-[#2055FF]/20 border border-[#3B82F6]/40 flex items-center justify-center">
              <Sparkles className="w-3 h-3 text-[#60A5FA]" />
            </span>
            <span className="text-xs font-display font-semibold text-white">
              Career Match Twin
            </span>
          </div>
          <span className="text-[10px] font-mono text-zinc-500">Groq / Gemini</span>
        </div>

        <div className="rounded-lg bg-white/[0.06] border border-white/[0.08] px-3.5 py-2.5 text-xs text-zinc-200 mb-3.5">
          Which AI internships fit my Python &amp; FastAPI experience?
        </div>

        <p className="text-xs text-zinc-300 leading-relaxed">
          Anthropic Generative AI Intern (91/100) and Linear Full-Stack AI Intern (84/100) match your FastAPI and RAG stack with{" "}
          <span className="text-white font-medium">no blocking visa gates</span>. Missing skill to review: Kubernetes.
        </p>

        <div className="mt-3.5 flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
          <span className="px-2 py-0.5 rounded bg-[#2055FF]/25 border border-[#3B82F6]/40 text-blue-200">
            6 live feeds
          </span>
          <span className="px-2 py-0.5 rounded bg-[#2055FF]/25 border border-[#3B82F6]/40 text-blue-200">
            4-pillar rubric
          </span>
          <span className="text-zinc-500 ml-1">grounded in profile</span>
        </div>
      </motion.div>
    </div>
  );
}
