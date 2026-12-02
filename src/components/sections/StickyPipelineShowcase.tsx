"use client";

import { useEffect, useRef, useState } from "react";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
} from "framer-motion";
import { CheckCircle2, Cpu, FileSearch, Globe2, Mic } from "lucide-react";

const PIPELINE_STEPS = [
  {
    id: 1,
    eyebrow: "01 • Candidate Profile",
    title: "Resume Parsing & Eligibility Matrix",
    desc: "Upload PDF or DOCX resumes to extract skills, projects, links, graduation timeline, and regional work authorization automatically.",
    metrics: [
      "PDF, DOCX & TXT structured extraction",
      "Academic year & graduation alignment",
      "Regional work-authorization matrix",
    ],
  },
  {
    id: 2,
    eyebrow: "02 • Multi-Source Discovery",
    title: "Firecrawl + Public ATS Aggregation",
    desc: "Crawl Greenhouse, Lever, Ashby, Remotive, Arbeitnow, and custom career portals in Internships or Full-Time Jobs mode.",
    metrics: [
      "RFC 9309 robots.txt compliance checks",
      "Canonical deduplication across boards",
      "Deadline, stipend/salary & email extraction",
    ],
  },
  {
    id: 3,
    eyebrow: "03 • Guardrails & Fit",
    title: "Prompt-Injection Defense & 4-Pillar Score",
    desc: "Strip hidden text and Unicode tags from untrusted postings, enforce hard eligibility gates, and compute transparent compatibility.",
    metrics: [
      "posting_guard content sanitization",
      "Work Auth, Language & Deadline gates",
      "35% Tech / 25% Elig / 25% Domain / 15% Logistics",
    ],
  },
  {
    id: 4,
    eyebrow: "04 • Apply, Export & Prep",
    title: "ATS Tailoring, Tracker Excel & Mock Rounds",
    desc: "Tailor grounded 1-page resumes, run adaptive AI mock interviews, bulk-save to Tracker, and export Excel sheets with clickable apply links.",
    metrics: [
      "ATS keyword audit & cliché detector",
      "Multi-turn AI mock interview + scorecard",
      "Excel (.xlsx) export with direct apply URLs",
    ],
  },
];

function StageVisual({ activeStep }: { activeStep: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let t = 0;
    let visible = true;

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      ctx.strokeStyle = "rgba(129, 140, 248, 0.06)";
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y < h; y += 28) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      if (activeStep === 1) {
        const cx = w / 2;
        const cy = h / 2;
        for (let i = 0; i < 16; i++) {
          const y = cy - 95 + i * 12;
          const xOff = Math.sin(t + i * 0.45) * 65;
          const depth = Math.cos(t + i * 0.45);
          ctx.beginPath();
          ctx.moveTo(cx + xOff, y);
          ctx.lineTo(cx - xOff, y);
          ctx.strokeStyle = `rgba(255,255,255,${Math.max(0.06, (depth + 1) * 0.14)})`;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(cx + xOff, y, (depth + 1.4) * 2.6, 0, Math.PI * 2);
          ctx.fillStyle = depth > 0 ? "#818CF8" : "#4F46E5";
          ctx.fill();

          ctx.beginPath();
          ctx.arc(cx - xOff, y, (-depth + 1.4) * 2.6, 0, Math.PI * 2);
          ctx.fillStyle = depth < 0 ? "#38BDF8" : "#0284C7";
          ctx.fill();
        }
      } else if (activeStep === 2) {
        const cx = w / 2;
        const cy = h / 2;
        for (const r of [38, 74, 110]) {
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.strokeStyle = "rgba(129, 140, 248, 0.22)";
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(t) * 112, cy + Math.sin(t) * 112);
        ctx.strokeStyle = "rgba(56, 189, 248, 0.8)";
        ctx.lineWidth = 2;
        ctx.stroke();

        const nodes = [
          { a: 0.7, r: 62, c: "#818CF8" },
          { a: 2.1, r: 90, c: "#38BDF8" },
          { a: 3.8, r: 48, c: "#34D399" },
          { a: 5.2, r: 96, c: "#A78BFA" },
        ];
        for (const n of nodes) {
          const pulse = 3.5 + Math.sin(t * 2 + n.a) * 1.5;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(n.a) * n.r, cy + Math.sin(n.a) * n.r, pulse, 0, Math.PI * 2);
          ctx.fillStyle = n.c;
          ctx.fill();
        }
      } else if (activeStep === 3) {
        const points = [26, 38, 52, 64, 79, 91];
        const stepX = (w - 64) / (points.length - 1);
        ctx.beginPath();
        points.forEach((v, idx) => {
          const px = 32 + idx * stepX;
          const py = h - 32 - (v / 100) * (h - 68);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.strokeStyle = "#818CF8";
        ctx.lineWidth = 3;
        ctx.stroke();

        const scanX = 32 + ((t * 48) % (w - 64));
        ctx.beginPath();
        ctx.moveTo(scanX, 20);
        ctx.lineTo(scanX, h - 20);
        ctx.strokeStyle = "rgba(56, 189, 248, 0.55)";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        points.forEach((v, idx) => {
          const px = 32 + idx * stepX;
          const py = h - 32 - (v / 100) * (h - 68);
          ctx.beginPath();
          ctx.arc(px, py, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = idx === points.length - 1 ? "#34D399" : "#818CF8";
          ctx.fill();
        });
      } else {
        const bars = 34;
        const gap = (w - 60) / bars;
        const midY = h / 2;
        for (let i = 0; i < bars; i++) {
          const amp =
            Math.abs(Math.sin(t * 1.6 + i * 0.35) * Math.cos(t * 0.7 + i * 0.18)) * 68 + 8;
          ctx.fillStyle = i % 5 === 0 ? "rgba(56, 189, 248, 0.85)" : "rgba(129, 140, 248, 0.78)";
          ctx.fillRect(30 + i * gap, midY - amp / 2, 4, amp);
        }
      }

      if (visible && !prefersReduced) {
        t += 0.03;
        rafId = requestAnimationFrame(draw);
      }
    };

    const io = new IntersectionObserver(
      (entries) => {
        visible = entries[0]?.isIntersecting ?? true;
        cancelAnimationFrame(rafId);
        if (visible) draw();
      },
      { threshold: 0.05 }
    );
    io.observe(canvas);
    draw();

    return () => {
      cancelAnimationFrame(rafId);
      io.disconnect();
    };
  }, [activeStep, prefersReduced]);

  const icons = [FileSearch, Globe2, Cpu, Mic];
  const Icon = icons[activeStep - 1] ?? Cpu;

  return (
    <div className="w-full h-full flex flex-col justify-between p-6">
      <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400 border-b border-white/[0.07] pb-3">
        <span className="flex items-center gap-2 text-indigo-300">
          <span className="w-2 h-2 rounded-full bg-indigo-400 animate-pulse" />
          Stage 0{activeStep} Telemetry
        </span>
        <Icon className="w-4 h-4 text-sky-400" />
      </div>

      <div className="flex-1 flex items-center justify-center">
        <canvas ref={canvasRef} width={400} height={240} className="w-full h-auto max-h-[240px]" />
      </div>

      <div className="text-[11px] font-mono text-zinc-400 border-t border-white/[0.07] pt-3 flex justify-between">
        <span>{PIPELINE_STEPS[activeStep - 1]?.eyebrow}</span>
        <span className="text-emerald-400">Live Engine</span>
      </div>
    </div>
  );
}

export function StickyPipelineShowcase() {
  const [activeStep, setActiveStep] = useState(1);
  const timelineRef = useRef<HTMLDivElement | null>(null);

  const { scrollYProgress } = useScroll({
    target: timelineRef,
    offset: ["start center", "end center"],
  });
  const scaleY = useSpring(scrollYProgress, {
    stiffness: 140,
    damping: 26,
    restDelta: 0.001,
  });

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const id = Number(entry.target.getAttribute("data-pipeline-step"));
            if (id) setActiveStep(id);
          }
        }
      },
      { root: null, rootMargin: "-40% 0px -40% 0px", threshold: 0 }
    );

    const nodes = document.querySelectorAll("[data-pipeline-step]");
    nodes.forEach((n) => observer.observe(n));
    return () => observer.disconnect();
  }, []);

  return (
    <section
      id="pipeline"
      className="relative w-full bg-[#09090B] py-24 sm:py-32 border-b border-white/[0.06]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-8 relative z-10">
        <div className="max-w-3xl mb-16 sm:mb-20">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] mb-3.5">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
            <span className="font-mono text-[11px] text-zinc-300">Operational Lifecycle</span>
          </div>
          <h2 className="text-3xl sm:text-5xl font-display font-bold text-white tracking-tight">
            From raw resume to tracked offer
          </h2>
          <p className="mt-4 text-zinc-400 font-sans leading-relaxed">
            Four connected AI workflows designed for students, freshers, and full-time engineers.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start relative">
          {/* Sticky Desktop Stage */}
          <div className="hidden lg:block lg:col-span-6 sticky top-28 w-full aspect-[4/3] rounded-2xl overflow-hidden glass-card border border-white/[0.09] z-20">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeStep}
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="w-full h-full"
              >
                <StageVisual activeStep={activeStep} />
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Scroll-driven Timeline Steps */}
          <div
            ref={timelineRef}
            className="lg:col-span-6 flex flex-col gap-16 sm:gap-24 relative pl-8 sm:pl-12"
          >
            <div className="absolute left-0 top-0 bottom-0 w-[2px] bg-white/[0.08]">
              <motion.div
                className="w-full h-full bg-gradient-to-b from-indigo-500 via-violet-400 to-sky-400 origin-top will-change-transform"
                style={{ scaleY }}
              />
            </div>

            {PIPELINE_STEPS.map((item) => {
              const isActive = activeStep === item.id;
              return (
                <div
                  key={item.id}
                  data-pipeline-step={item.id}
                  onClick={() => setActiveStep(item.id)}
                  className={`relative flex flex-col items-start cursor-pointer transition-[transform,opacity] duration-500 ease-out ${
                    isActive ? "opacity-100 scale-100" : "opacity-45 scale-[0.985]"
                  }`}
                >
                  <div
                    className={`absolute -left-8 sm:-left-12 top-0 -translate-x-1/2 w-7 h-7 rounded-full flex items-center justify-center border transition-all duration-300 ${
                      isActive
                        ? "bg-[#121216] border-indigo-400 text-indigo-300 shadow-[0_0_20px_rgba(99,102,241,0.35)] scale-110"
                        : "bg-[#09090B] border-white/15 text-zinc-500"
                    }`}
                  >
                    <span className="text-[11px] font-mono font-semibold">{item.id}</span>
                  </div>

                  <span className="text-[11px] font-mono text-indigo-300 mb-1.5">
                    {item.eyebrow}
                  </span>
                  <h3 className="text-xl sm:text-2xl font-display font-bold text-white mb-2.5 tracking-tight">
                    {item.title}
                  </h3>
                  <p className="text-sm text-zinc-400 leading-relaxed mb-5">
                    {item.desc}
                  </p>

                  <div className="flex flex-col gap-2 w-full">
                    {item.metrics.map((m) => (
                      <div
                        key={m}
                        className="flex items-center gap-2.5 py-1.5 border-b border-white/[0.06] text-xs font-mono text-zinc-300"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                        <span>{m}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
