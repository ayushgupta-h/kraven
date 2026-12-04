import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { useRef, useState } from "react";

interface OrbitNode {
  id: string;
  label: string;
  side: "left" | "right";
  offsetClass: string;
  detail: string;
}

const ORBIT_NODES: OrbitNode[] = [
  {
    id: "crawl",
    label: "ATS CRAWLING",
    side: "left",
    offsetClass: "lg:translate-x-10",
    detail: "Pulls live openings from Greenhouse, Lever, Ashby, Remotive, Arbeitnow, and Firecrawl.",
  },
  {
    id: "robots",
    label: "ROBOTS GUARD",
    side: "left",
    offsetClass: "lg:translate-x-0",
    detail: "Validates public HTTP destinations, blocks private/SSRF targets, and enforces RFC 9309 rules.",
  },
  {
    id: "sanitize",
    label: "SANITIZATION",
    side: "left",
    offsetClass: "lg:-translate-x-4",
    detail: "Strips hidden HTML blocks, Unicode tag smuggling, and embedded prompt-injection lines.",
  },
  {
    id: "dedup",
    label: "DEDUPLICATION",
    side: "left",
    offsetClass: "lg:translate-x-8",
    detail: "Computes canonical company + role + board keys so identical listings never clutter your queue.",
  },
  {
    id: "skills",
    label: "SKILL PARSING",
    side: "right",
    offsetClass: "lg:-translate-x-10",
    detail: "Extracts compensation currency, work mode, region, deadlines, and technical stack requirements.",
  },
  {
    id: "fit",
    label: "4-PILLAR FIT",
    side: "right",
    offsetClass: "lg:translate-x-0",
    detail: "Scores every posting across Technical (35%), Eligibility (25%), Domain (25%), and Logistics (15%).",
  },
  {
    id: "gates",
    label: "ELIGIBILITY GATE",
    side: "right",
    offsetClass: "lg:translate-x-4",
    detail: "Flags citizenship restrictions, visa non-sponsorship, enrollment rules, and language mismatches.",
  },
  {
    id: "ats",
    label: "ATS SCANNER",
    side: "right",
    offsetClass: "lg:-translate-x-4",
    detail: "Audits resume keyword coverage, missing requirements, metrics, and generic cliché traps.",
  },
  {
    id: "tailor",
    label: "RESUME TAILOR",
    side: "right",
    offsetClass: "lg:-translate-x-12",
    detail: "Synthesizes grounded Markdown resumes, cover letters, and hiring-manager critiques.",
  },
];

export function OrbitalProcessingEngine() {
  const sectionRef = useRef<HTMLDivElement>(null);
  const prefersReduced = useReducedMotion();
  const [selectedId, setSelectedId] = useState<string>("fit");

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start end", "end start"],
  });
  const orbitY = useTransform(scrollYProgress, [0, 1], prefersReduced ? [0, 0] : [22, -22]);

  const activeNode = ORBIT_NODES.find((n) => n.id === selectedId) ?? ORBIT_NODES[5];
  const leftNodes = ORBIT_NODES.filter((n) => n.side === "left");
  const rightNodes = ORBIT_NODES.filter((n) => n.side === "right");

  return (
    <section
      id="pipeline"
      ref={sectionRef}
      className="py-24 sm:py-32 px-4 sm:px-8 max-w-7xl mx-auto border-t border-white/[0.08]"
    >
      {/* Headline with inline 3D Database Cylinder Emblem */}
      <div className="text-center max-w-4xl mx-auto mb-16">
        <h2 className="text-4xl sm:text-5xl lg:text-6xl font-display font-bold tracking-[-0.035em] leading-[1.06] text-white">
          Turn raw{" "}
          <span
            aria-hidden="true"
            className="inline-flex align-middle mx-1.5 w-12 h-12 rounded-xl border border-white/15 bg-gradient-to-b from-zinc-700 to-zinc-900 items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.9)]"
          >
            <svg viewBox="0 0 28 28" className="w-7 h-7">
              <ellipse cx="14" cy="7" rx="9" ry="3.5" fill="#E4E4E7" />
              <path d="M5 7v5c0 1.9 4 3.5 9 3.5s9-1.6 9-3.5V7" fill="#A1A1AA" />
              <ellipse cx="14" cy="12" rx="9" ry="3.2" fill="#D4D4D8" />
              <path d="M5 12v5c0 1.9 4 3.5 9 3.5s9-1.6 9-3.5v-5" fill="#71717A" />
              <ellipse cx="14" cy="17" rx="9" ry="3.2" fill="#2055FF" fillOpacity="0.85" />
              <path d="M5 17v4.5c0 1.9 4 3.5 9 3.5s9-1.6 9-3.5V17" fill="#3F3F46" />
            </svg>
          </span>{" "}
          postings into rich context
        </h2>
        <p className="mt-4 text-sm sm:text-base text-zinc-400 max-w-xl mx-auto">
          Every crawled listing moves through nine deterministic security, classification, and AI matching stages before landing on your board.
        </p>
      </div>

      {/* Orbital Field */}
      <motion.div
        style={{ y: orbitY }}
        className="relative rounded-2xl border border-white/[0.07] bg-dot-matrix bg-[#050608] px-4 sm:px-8 py-12 sm:py-16 overflow-hidden"
      >
        {/* Concentric Tilted Orbital SVG Rings */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1100 420"
          className="hidden lg:block absolute inset-0 w-full h-full pointer-events-none"
        >
          <defs>
            <linearGradient id="orbitBlueGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="rgba(32,85,255,0.05)" />
              <stop offset="50%" stopColor="rgba(59,130,246,0.45)" />
              <stop offset="100%" stopColor="rgba(32,85,255,0.05)" />
            </linearGradient>
          </defs>
          <ellipse
            cx="550"
            cy="210"
            rx="470"
            ry="158"
            fill="none"
            stroke="url(#orbitBlueGrad)"
            strokeWidth="1"
            strokeDasharray="4 6"
          />
          <ellipse
            cx="550"
            cy="210"
            rx="340"
            ry="114"
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="1"
            strokeDasharray="3 5"
          />
          <ellipse
            cx="550"
            cy="210"
            rx="200"
            ry="68"
            fill="none"
            stroke="rgba(32,85,255,0.35)"
            strokeWidth="1"
          />
          {!prefersReduced && (
            <>
              <circle r="3.5" fill="#2055FF">
                <animateMotion
                  dur="12s"
                  repeatCount="indefinite"
                  path="M 80,210 A 470,158 0 1,0 1020,210 A 470,158 0 1,0 80,210"
                />
              </circle>
              <circle r="3" fill="#60A5FA">
                <animateMotion
                  dur="9s"
                  repeatCount="indefinite"
                  path="M 210,210 A 340,114 0 1,1 890,210 A 340,114 0 1,1 210,210"
                />
              </circle>
            </>
          )}
        </svg>

        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 items-center gap-8">
          {/* Left Pills */}
          <div className="lg:col-span-4 flex flex-col gap-4 items-center lg:items-start">
            {leftNodes.map((node) => {
              const active = selectedId === node.id;
              return (
                <button
                  key={node.id}
                  type="button"
                  onMouseEnter={() => setSelectedId(node.id)}
                  onClick={() => setSelectedId(node.id)}
                  className={`${node.offsetClass} inline-flex items-center gap-2 px-3.5 py-2 rounded-md border font-mono text-[11px] tracking-wider transition-all ${
                    active
                      ? "bg-[#2055FF] border-[#60A5FA] text-white shadow-[0_0_20px_rgba(32,85,255,0.5)]"
                      : "bg-[#0B0C10]/90 border-white/15 text-zinc-300 hover:border-white/35 hover:text-white"
                  }`}
                >
                  <span>{node.label}</span>
                  <span className={active ? "text-white" : "text-zinc-500"}>+</span>
                </button>
              );
            })}
          </div>

          {/* Center 3-Tier Metallic Core + Readout */}
          <div className="lg:col-span-4 flex flex-col items-center text-center">
            <div className="relative w-28 h-28 flex items-center justify-center">
              <div
                aria-hidden="true"
                className="absolute inset-0 rounded-full blur-2xl bg-[#2055FF]/30"
              />
              <svg viewBox="0 0 120 120" className="relative w-24 h-24 drop-shadow-[0_14px_26px_rgba(0,0,0,0.85)]">
                <defs>
                  <linearGradient id="metalSide" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#3F3F46" />
                    <stop offset="45%" stopColor="#D4D4D8" />
                    <stop offset="100%" stopColor="#27272A" />
                  </linearGradient>
                  <linearGradient id="metalTop" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#FAFAFA" />
                    <stop offset="100%" stopColor="#A1A1AA" />
                  </linearGradient>
                </defs>
                {/* Bottom Disk */}
                <path d="M22 76v18c0 8.5 17 15 38 15s38-6.5 38-15V76" fill="url(#metalSide)" />
                <ellipse cx="60" cy="76" rx="38" ry="13" fill="url(#metalTop)" />
                {/* Middle Disk */}
                <path d="M22 50v18c0 8.5 17 15 38 15s38-6.5 38-15V50" fill="url(#metalSide)" />
                <ellipse cx="60" cy="50" rx="38" ry="13" fill="url(#metalTop)" />
                {/* Top Disk */}
                <path d="M22 24v18c0 8.5 17 15 38 15s38-6.5 38-15V24" fill="url(#metalSide)" />
                <ellipse cx="60" cy="24" rx="38" ry="13" fill="url(#metalTop)" />
                <ellipse cx="60" cy="24" rx="14" ry="5" fill="#2055FF" />
              </svg>
            </div>

            <div className="mt-4 font-mono text-[10px] tracking-[0.22em] text-zinc-400 uppercase">
              MULTIMODAL CAREER
              <br />
              PROCESSING
            </div>

            <div className="mt-5 w-full rounded-lg border border-white/10 bg-black/85 px-4 py-3 text-left">
              <div className="text-[10px] font-mono text-[#60A5FA] uppercase mb-1">
                {activeNode.label}
              </div>
              <p className="text-xs text-zinc-300 leading-relaxed">{activeNode.detail}</p>
            </div>
          </div>

          {/* Right Pills */}
          <div className="lg:col-span-4 flex flex-col gap-4 items-center lg:items-end">
            {rightNodes.map((node) => {
              const active = selectedId === node.id;
              return (
                <button
                  key={node.id}
                  type="button"
                  onMouseEnter={() => setSelectedId(node.id)}
                  onClick={() => setSelectedId(node.id)}
                  className={`${node.offsetClass} inline-flex items-center gap-2 px-3.5 py-2 rounded-md border font-mono text-[11px] tracking-wider transition-all ${
                    active
                      ? "bg-[#2055FF] border-[#60A5FA] text-white shadow-[0_0_20px_rgba(32,85,255,0.5)]"
                      : "bg-[#0B0C10]/90 border-white/15 text-zinc-300 hover:border-white/35 hover:text-white"
                  }`}
                >
                  <span>{node.label}</span>
                  <span className={active ? "text-white" : "text-zinc-500"}>+</span>
                </button>
              );
            })}
          </div>
        </div>
      </motion.div>
    </section>
  );
}
