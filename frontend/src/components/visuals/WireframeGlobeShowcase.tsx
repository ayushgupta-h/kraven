import { Link } from "react-router-dom";
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
} from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, FileSpreadsheet, FileText, Sparkles } from "lucide-react";

const STAGES = [
  {
    num: "01",
    title: "Discovered & scored live",
    subtitle:
      "Every crawl merges ATS openings, checks work authorization & language gates, and ranks high-fit roles against your verified skills.",
  },
  {
    num: "02",
    title: "Synthesized into context",
    subtitle:
      "Turn role requirements and your Profile Studio facts into ATS keyword reports, tailored Markdown resumes, and grounded cover letters.",
  },
  {
    num: "03",
    title: "Tracked & interview ready",
    subtitle:
      "Move shortlisted roles across Kanban columns, rehearse AI mock interviews with rubric scoring, and export hyperlinked Excel trackers.",
  },
] as const;

const GLOBE_NODES = [
  { lat: 0.55, lon: 0.2 },
  { lat: -0.35, lon: 1.1 },
  { lat: 0.25, lon: 2.0 },
  { lat: -0.5, lon: 2.9 },
  { lat: 0.65, lon: 3.7 },
  { lat: -0.15, lon: 4.5 },
  { lat: 0.4, lon: 5.3 },
  { lat: -0.6, lon: 0.8 },
  { lat: 0.1, lon: 3.1 },
  { lat: 0.72, lon: 1.5 },
  { lat: -0.22, lon: 5.7 },
  { lat: 0.32, lon: 4.1 },
];

export function WireframeGlobeShowcase() {
  const sectionRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const prefersReduced = useReducedMotion();
  const [activeStage, setActiveStage] = useState<0 | 1 | 2>(0);
  const scrollProgressRef = useRef(0);

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start start", "end end"],
  });

  useMotionValueEvent(scrollYProgress, "change", (latest) => {
    scrollProgressRef.current = latest;
    if (latest < 0.34) {
      setActiveStage(0);
    } else if (latest < 0.68) {
      setActiveStage(1);
    } else {
      setActiveStage(2);
    }
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let width = 380;
    let height = 380;
    const startTime = performance.now();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      width = rect.width;
      height = rect.height;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const draw = (now: number) => {
      const elapsed = (now - startTime) / 1000;
      const idleSpin = prefersReduced ? 0 : elapsed * 0.22;
      const scrollSpin = prefersReduced ? 0 : scrollProgressRef.current * Math.PI * 1.4;
      const yaw = idleSpin + scrollSpin;
      const pitch = 0.28;

      ctx.clearRect(0, 0, width, height);
      const cx = width / 2;
      const cy = height / 2;
      const r = Math.min(width, height) * 0.42;

      const project = (lat: number, lon: number) => {
        const x0 = Math.cos(lat) * Math.sin(lon + yaw);
        const y0 = Math.sin(lat);
        const z0 = Math.cos(lat) * Math.cos(lon + yaw);

        const y1 = y0 * Math.cos(pitch) - z0 * Math.sin(pitch);
        const z1 = y0 * Math.sin(pitch) + z0 * Math.cos(pitch);
        return { x: cx + x0 * r, y: cy - y1 * r, z: z1 };
      };

      // Outer globe outline circle
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Latitude parallels
      for (const deg of [-60, -35, -12, 12, 35, 60]) {
        const lat = (deg * Math.PI) / 180;
        ctx.beginPath();
        for (let s = 0; s <= 72; s++) {
          const lon = (s / 72) * Math.PI * 2;
          const p = project(lat, lon);
          if (s === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.strokeStyle = "rgba(255, 255, 255, 0.10)";
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }

      // Longitude meridians
      for (let m = 0; m < 10; m++) {
        const lon = (m / 10) * Math.PI * 2;
        ctx.beginPath();
        for (let s = 0; s <= 48; s++) {
          const lat = -Math.PI / 2 + (s / 48) * Math.PI;
          const p = project(lat, lon);
          if (s === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.strokeStyle = "rgba(255, 255, 255, 0.11)";
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }

      // Glowing Cobalt Nodes on front hemisphere
      GLOBE_NODES.forEach((node, idx) => {
        const p = project(node.lat, node.lon);
        if (p.z < -0.15) return;
        const pulse = prefersReduced ? 1 : 0.78 + 0.22 * Math.sin(elapsed * 2.4 + idx);
        const alpha = Math.max(0.25, (p.z + 0.2) * 0.9);
        const dotR = (2.2 + Math.max(0, p.z) * 1.4) * pulse;

        ctx.beginPath();
        ctx.arc(p.x, p.y, dotR * 2.6, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(32, 85, 255, ${alpha * 0.28})`;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(p.x, p.y, dotR, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(96, 165, 250, ${alpha})`;
        ctx.fill();
      });

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [prefersReduced]);

  const indicatorPositions = [
    { cx: 46, cy: 64 },
    { cx: 68, cy: 190 },
    { cx: 46, cy: 316 },
  ] as const;

  return (
    <section
      id="self-improving"
      ref={sectionRef}
      className="relative py-24 sm:py-32 px-4 sm:px-8 max-w-7xl mx-auto border-t border-white/[0.08] lg:min-h-[220vh]"
    >
      {/* Top Section Header */}
      <div className="text-center max-w-4xl mx-auto mb-16">
        <h2 className="text-4xl sm:text-5xl lg:text-6xl font-display font-bold tracking-[-0.035em] leading-[1.06] text-white">
          Make your job search self{" "}
          <motion.span
            aria-hidden="true"
            animate={prefersReduced ? undefined : { rotate: 360 }}
            transition={{ duration: 16, repeat: Infinity, ease: "linear" }}
            className="inline-flex align-middle mx-1 w-11 h-11 rounded-xl border border-[#3B82F6]/40 bg-[#0B0C10] items-center justify-center shadow-[0_0_24px_rgba(32,85,255,0.4)]"
          >
            <svg viewBox="0 0 28 28" className="w-7 h-7">
              <ellipse
                cx="14"
                cy="14"
                rx="10"
                ry="4.2"
                transform="rotate(35 14 14)"
                fill="none"
                stroke="#60A5FA"
                strokeWidth="1.6"
              />
              <ellipse
                cx="14"
                cy="14"
                rx="10"
                ry="4.2"
                transform="rotate(-35 14 14)"
                fill="none"
                stroke="#93C5FD"
                strokeWidth="1.6"
              />
              <circle cx="14" cy="14" r="2.2" fill="#2055FF" />
            </svg>
          </motion.span>{" "}
          improving
        </h2>
        <p className="mt-4 text-sm sm:text-base text-zinc-400 max-w-2xl mx-auto leading-relaxed">
          Compress the distance between live job discovery and confident applications. InternOps scores role fit, tailors your resume, and preps your technical interviews in one continuous loop.
        </p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link to="/auth" className="btn-primary px-5 py-2.5">
            Launch Workspace <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <Link to="/discover" className="btn-secondary px-5 py-2.5">
            Explore Discovery
          </Link>
        </div>
      </div>

      {/* Scroll-Pinned 2-Column Interactive Stage */}
      <div className="lg:sticky lg:top-24 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        {/* Left: Wireframe Globe + Curved Stage Arc */}
        <div className="lg:col-span-6 flex items-center justify-center">
          <div className="relative flex items-center justify-center w-full max-w-[440px]">
            <div className="w-[290px] h-[290px] sm:w-[360px] sm:h-[360px] relative">
              <canvas ref={canvasRef} className="w-full h-full block" />
            </div>

            {/* Curved Progress Arc with Travelling Cobalt Orb */}
            <svg
              viewBox="0 0 88 380"
              className="w-16 sm:w-20 h-[290px] sm:h-[360px] -ml-6 shrink-0"
              aria-label="Workflow progression indicator"
            >
              <path
                d="M 18 22 Q 84 190 18 358"
                fill="none"
                stroke="rgba(255,255,255,0.16)"
                strokeWidth="1.5"
                strokeDasharray="3 4"
              />
              {indicatorPositions.map((pt, idx) => (
                <g
                  key={idx}
                  onClick={() => setActiveStage(idx as 0 | 1 | 2)}
                  className="cursor-pointer"
                >
                  <circle
                    cx={pt.cx}
                    cy={pt.cy}
                    r={activeStage === idx ? 9 : 4.5}
                    fill={activeStage === idx ? "#2055FF" : "#27272A"}
                    stroke={activeStage === idx ? "#93C5FD" : "rgba(255,255,255,0.28)"}
                    strokeWidth="1.5"
                  />
                </g>
              ))}
            </svg>
          </div>
        </div>

        {/* Right: Cross-fading Stage Preview Card + Interactive Stage Stepper */}
        <div className="lg:col-span-6 space-y-6">
          {/* Manual Stage Switcher Pills */}
          <div className="flex items-center gap-2">
            {STAGES.map((st, idx) => (
              <button
                key={st.num}
                type="button"
                onClick={() => setActiveStage(idx as 0 | 1 | 2)}
                className={`px-3 py-1.5 rounded-md font-mono text-[11px] border transition-colors ${
                  activeStage === idx
                    ? "bg-[#2055FF] border-[#60A5FA] text-white"
                    : "bg-[#0B0C10] border-white/10 text-zinc-400 hover:text-white"
                }`}
              >
                {st.num} • {st.title.split(" ")[0]}
              </button>
            ))}
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={activeStage}
              initial={prefersReduced ? undefined : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? undefined : { opacity: 0, y: -12 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-6"
            >
              {activeStage === 0 && (
                <div className="rounded-xl border border-white/15 bg-[#0B0C10] p-6 shadow-glass-md space-y-4">
                  <div className="text-xs font-mono text-[#60A5FA] flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5" /> Live ATS Signal Summary
                  </div>
                  <p className="text-sm sm:text-base text-zinc-200 leading-relaxed">
                    This workspace scans{" "}
                    <span className="px-2 py-0.5 rounded bg-[#2055FF] text-white font-mono text-xs">
                      6 sources
                    </span>{" "}
                    backed by{" "}
                    <span className="px-2 py-0.5 rounded bg-[#2055FF] text-white font-mono text-xs">
                      45,000+ skill checks
                    </span>{" "}
                    with{" "}
                    <span className="px-2 py-0.5 rounded bg-[#2055FF] text-white font-mono text-xs">
                      4 pillars
                    </span>{" "}
                    focused on your highest-probability roles:
                  </p>
                  <div className="space-y-2 pt-2 border-t border-white/[0.08] text-xs font-mono">
                    <div className="flex items-center justify-between text-zinc-300">
                      <span>• Anthropic — Generative AI Engineering Intern</span>
                      <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                        ↑ 91% fit
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-zinc-300">
                      <span>• Linear — Full-Stack AI Intern</span>
                      <span className="px-2 py-0.5 rounded bg-[#2055FF]/25 text-blue-300">
                        ↑ 84% fit
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {activeStage === 1 && (
                <div className="space-y-3">
                  <div className="rounded-lg border border-white/15 bg-[#0B0C10] px-4 py-3 text-xs font-mono text-zinc-200 flex items-center gap-2.5">
                    <Sparkles className="w-4 h-4 text-[#60A5FA] shrink-0" />
                    <span>Tailor resume &amp; ATS keyword scan for Anthropic AI Intern</span>
                  </div>
                  <div className="rounded-xl border border-white/15 bg-[#0B0C10] p-6 shadow-glass-md space-y-4">
                    <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
                      <span className="text-xs font-mono text-zinc-300 flex items-center gap-2">
                        <FileText className="w-3.5 h-3.5 text-[#60A5FA]" />
                        Tailored Resume — Anthropic
                      </span>
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-mono">
                        ATS Score 94/100
                      </span>
                    </div>
                    <div className="text-lg font-display font-bold text-white">
                      Resume Tailoring &amp; Critique
                    </div>
                    <div className="space-y-2 text-xs text-zinc-400">
                      <div className="h-2.5 w-4/5 rounded bg-white/10" />
                      <div className="h-2.5 w-full rounded bg-white/[0.07]" />
                      <div className="h-2.5 w-3/4 rounded bg-white/[0.05]" />
                    </div>
                  </div>
                </div>
              )}

              {activeStage === 2 && (
                <div className="rounded-xl border border-white/15 bg-[#0B0C10] p-6 shadow-glass-md space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
                    <span className="text-xs font-mono text-white flex items-center gap-2">
                      <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                      Application Studio &amp; Interview Simulator
                    </span>
                    <span className="text-[10px] font-mono text-[#60A5FA]">Ready to export</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                    <div className="rounded-lg bg-black border border-white/[0.08] p-3">
                      <div className="text-zinc-500 text-[10px]">Mock Rating</div>
                      <div className="text-lg font-bold text-white mt-0.5">8.8 / 10</div>
                    </div>
                    <div className="rounded-lg bg-black border border-white/[0.08] p-3">
                      <div className="text-zinc-500 text-[10px]">Tracker Export</div>
                      <div className="text-sm font-semibold text-emerald-300 mt-1 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5" /> .xlsx Ready
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Formula-safe CSV &amp; formatted Excel sheets preserve direct apply links, follow-up reminders, and interview notes.
                  </p>
                </div>
              )}

              {/* Bottom Caption Matching Reference Video 00:06 */}
              <div>
                <div className="flex items-center gap-2.5 mb-2">
                  <span className="px-2 py-0.5 rounded bg-[#2055FF] text-[11px] font-mono font-semibold text-white">
                    {STAGES[activeStage].num}
                  </span>
                  <h3 className="text-xl font-display font-bold text-white">
                    {STAGES[activeStage].title}
                  </h3>
                </div>
                <p className="text-sm text-zinc-400 leading-relaxed max-w-lg">
                  {STAGES[activeStage].subtitle}
                </p>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}
