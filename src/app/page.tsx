"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from "framer-motion";
import {
  ArrowRight,
  BookmarkPlus,
  Bot,
  Briefcase,
  CheckCircle2,
  Compass,
  FileSpreadsheet,
  FileText,
  Globe2,
  GraduationCap,
  Layers,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { AmbientBackdrop } from "@/components/chrome/AmbientBackdrop";
import { StickyPipelineShowcase } from "@/components/sections/StickyPipelineShowcase";
import {
  MagneticButton,
  ScrollReveal,
  StaggerCard,
  StaggerGrid,
} from "@/components/motion/ScrollPrimitives";
import { GateBadge, ScoreRing } from "@/components/ui/SharedUi";

const MARQUEE_TAGS = [
  "Greenhouse ATS",
  "Lever ATS",
  "Ashby ATS",
  "Firecrawl v2",
  "Remotive Remote",
  "Arbeitnow EU",
  "Groq Llama/Qwen",
  "OpenRouter Free Fallback",
  "Gemini 2.5 Flash",
  "ExcelJS Hyperlink Export",
  "RFC 9309 Robots Guard",
  "Dual Internships / Jobs Mode",
];

const PREVIEW_ROWS = [
  {
    role: "Generative AI Engineering Intern",
    company: "Anthropic",
    meta: "San Francisco • Hybrid • $55/hr",
    score: 91,
    elig: "PASS",
    lang: "PASS",
    tags: ["Generative AI", "PyTorch", "RAG"],
  },
  {
    role: "Full-Stack AI Intern (2027)",
    company: "Linear",
    meta: "Remote • Paid • 12 weeks",
    score: 84,
    elig: "PASS",
    lang: "PASS",
    tags: ["TypeScript", "React", "FastAPI"],
  },
  {
    role: "Systems & ML Infrastructure Intern",
    company: "Databricks",
    meta: "Bengaluru • Hybrid • Stipend listed",
    score: 76,
    elig: "FLAG",
    lang: "PASS",
    tags: ["Docker", "Kubernetes", "Python"],
  },
];

export default function LandingPage() {
  const prefersReduced = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  const heroRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const disableHeroScroll = mounted && Boolean(prefersReduced);

  const { scrollYProgress: heroScroll } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });

  const smoothHeroScroll = useSpring(heroScroll, {
    stiffness: 110,
    damping: 26,
    mass: 0.45,
  });

  const previewRotateX = useTransform(smoothHeroScroll, [0, 0.6], [8, 0]);
  const previewScale = useTransform(smoothHeroScroll, [0, 0.6], [0.97, 1]);
  const previewY = useTransform(smoothHeroScroll, [0, 1], [0, -28]);

  return (
    <div className="relative bg-[#09090B] text-zinc-100 overflow-x-hidden">
      {/* HERO WITH 3D PRODUCT PREVIEW */}
      <section
        id="hero"
        ref={heroRef}
        className="relative w-full pt-32 sm:pt-36 pb-20 sm:pb-28 px-4 sm:px-8 border-b border-white/[0.06] overflow-hidden"
      >
        <AmbientBackdrop />

        <div className="relative z-10 max-w-6xl mx-auto text-center flex flex-col items-center">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.1] text-xs font-mono text-zinc-300 mb-7 shadow-glass-sm"
          >
            <span className="w-2 h-2 rounded-full bg-indigo-400 animate-pulse" />
            <span>Internships &amp; Full-Time Jobs Workspace</span>
            <span className="text-zinc-600">•</span>
            <span className="text-indigo-300">Firecrawl + 3-LLM Failover</span>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
            className="text-4xl sm:text-6xl lg:text-7xl font-display font-bold tracking-tight text-white max-w-4xl leading-[1.06]"
          >
            The AI career workspace for{" "}
            <span className="bg-gradient-to-r from-indigo-300 via-violet-300 to-sky-300 bg-clip-text text-transparent">
              high-signal internships &amp; jobs
            </span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
            className="mt-6 max-w-2xl text-base sm:text-lg text-zinc-400 font-sans leading-relaxed"
          >
            Crawl live company career pages and public ATS boards, verify student eligibility
            before you apply, tailor resumes in one click, practice mock interviews, and export
            clickable Excel apply sheets.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="mt-9 flex flex-col sm:flex-row items-center gap-3.5 w-full sm:w-auto"
          >
            <MagneticButton>
              <Link
                href="/auth"
                className="btn-primary px-7 py-3.5 text-sm rounded-xl w-full sm:w-auto"
              >
                <span>Start Free Workspace</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </MagneticButton>
            <MagneticButton>
              <Link
                href="/discover"
                className="btn-secondary px-7 py-3.5 text-sm rounded-xl w-full sm:w-auto"
              >
                <Compass className="w-4 h-4 text-indigo-400" />
                <span>Explore Live Discovery</span>
              </Link>
            </MagneticButton>
          </motion.div>

          {/* Interactive 3D-Tilted Product Preview Window */}
          <div className="w-full max-w-5xl mt-16 [perspective:1200px]">
            <motion.div
              style={
                disableHeroScroll
                  ? undefined
                  : { rotateX: previewRotateX, scale: previewScale, y: previewY }
              }
              initial={{ opacity: 0, y: 28 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="rounded-2xl border border-white/[0.1] bg-[#0E0E13]/95 shadow-[0_32px_90px_-20px_rgba(0,0,0,0.9),0_0_50px_-15px_rgba(99,102,241,0.2)] overflow-hidden text-left will-change-transform"
            >
              {/* Window chrome bar */}
              <div className="px-4 py-3 border-b border-white/[0.07] bg-white/[0.02] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
                  <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
                  <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
                  <span className="ml-2 text-[11px] font-mono text-zinc-500">
                    internops.workspace / discover
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-500/20 border border-indigo-400/30 text-[10px] font-mono text-indigo-200">
                    <GraduationCap className="w-3 h-3" /> Internships
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/[0.08] text-[10px] font-mono text-zinc-400">
                    <Briefcase className="w-3 h-3" /> Jobs Only
                  </span>
                </div>
              </div>

              {/* Toolbar preview */}
              <div className="px-5 py-3.5 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-3 bg-white/[0.015]">
                <div className="flex items-center gap-2 text-xs font-mono text-zinc-400">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Showing 3 of 210 verified roles • Sorted by Fit Score</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-indigo-500/15 border border-indigo-400/30 text-[11px] font-mono text-indigo-200">
                    <BookmarkPlus className="w-3.5 h-3.5" /> Save All (210) to Tracker
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-mono text-emerald-300">
                    <FileSpreadsheet className="w-3.5 h-3.5" /> Export Excel (.xlsx)
                  </span>
                </div>
              </div>

              {/* Mini cards */}
              <div className="p-4 sm:p-5 grid grid-cols-1 gap-3">
                {PREVIEW_ROWS.map((row) => (
                  <div
                    key={row.role}
                    className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-indigo-400/35 transition-colors"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <ScoreRing score={row.score} />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <span className="text-sm sm:text-base font-display font-semibold text-white">
                            {row.role}
                          </span>
                          <GateBadge label="Elig" verdict={row.elig} />
                          <GateBadge label="Lang" verdict={row.lang} />
                        </div>
                        <p className="text-xs font-mono text-zinc-400">
                          <span className="text-zinc-200 font-medium">{row.company}</span> •{" "}
                          {row.meta}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {row.tags.map((t) => (
                        <span
                          key={t}
                          className="px-2.5 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-[10px] font-mono text-zinc-300"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* INTEGRATION MARQUEE */}
      <div className="relative border-b border-white/[0.06] bg-[#0B0B0F] py-5 marquee-wrap overflow-hidden">
        <div className="pointer-events-none absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-[#0B0B0F] to-transparent z-10" />
        <div className="pointer-events-none absolute inset-y-0 right-0 w-24 bg-gradient-to-l from-[#0B0B0F] to-transparent z-10" />
        <div className="animate-marquee flex items-center gap-4 whitespace-nowrap">
          {[...MARQUEE_TAGS, ...MARQUEE_TAGS].map((tag, idx) => (
            <span
              key={`${tag}-${idx}`}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/[0.03] border border-white/[0.07] text-[11px] font-mono text-zinc-400"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-400/80" />
              {tag}
            </span>
          ))}
        </div>
      </div>

      {/* BENTO CAPABILITIES GRID */}
      <section
        id="capabilities"
        className="relative py-24 sm:py-32 px-4 sm:px-8 border-b border-white/[0.06]"
      >
        <div className="max-w-7xl mx-auto">
          <ScrollReveal className="max-w-3xl mb-14">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] mb-3.5">
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-400" />
              <span className="font-mono text-[11px] text-zinc-300">Platform Capabilities</span>
            </div>
            <h2 className="text-3xl sm:text-5xl font-display font-bold text-white tracking-tight">
              Built for signal, not job-board spam
            </h2>
            <p className="mt-4 text-zinc-400 leading-relaxed">
              Every discovery run sanitizes untrusted postings, verifies student eligibility, ranks
              fit transparently, and equips you to apply and interview with confidence.
            </p>
          </ScrollReveal>

          <StaggerGrid className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-5">
            {/* Bento 1 - Featured 7 cols */}
            <StaggerCard className="lg:col-span-7 glass-card-emerald p-7 flex flex-col justify-between gap-6">
              <div>
                <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center text-indigo-300 mb-5">
                  <Globe2 className="w-5 h-5" />
                </div>
                <h3 className="text-xl font-display font-bold text-white mb-2">
                  Dual-Mode Discovery &amp; 9-Dimension Filters
                </h3>
                <p className="text-sm text-zinc-400 leading-relaxed max-w-xl">
                  Switch the entire workspace between Internships and Full-Time Jobs in one click.
                  Filter across AI/ML, GenAI, Full-Stack, Backend, Research, region, stipend/salary,
                  duration, and accepting-only status.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 pt-4 border-t border-white/[0.06]">
                {["Generative AI", "Backend", "Remote", "India / USA / EU", "Greenhouse & Ashby"].map(
                  (chip) => (
                    <span
                      key={chip}
                      className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/[0.07] text-[11px] font-mono text-zinc-300"
                    >
                      {chip}
                    </span>
                  )
                )}
              </div>
            </StaggerCard>

            {/* Bento 2 - 5 cols */}
            <StaggerCard className="lg:col-span-5 glass-card-gold p-7 flex flex-col justify-between gap-6">
              <div>
                <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-300 mb-5">
                  <Bot className="w-5 h-5" />
                </div>
                <h3 className="text-xl font-display font-bold text-white mb-2">
                  Resilient 3-Provider LLM Failover
                </h3>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  Automatic failover across Groq, OpenRouter, and Gemini with AES-256-GCM key
                  encryption so resume parsing, matching, and mock interviews never stall.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs font-mono text-zinc-300 pt-4 border-t border-white/[0.06]">
                <span className="px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                  Groq
                </span>
                <span className="text-zinc-600">→</span>
                <span className="px-2.5 py-1 rounded-md bg-indigo-500/15 border border-indigo-400/30 text-indigo-300">
                  OpenRouter
                </span>
                <span className="text-zinc-600">→</span>
                <span className="px-2.5 py-1 rounded-md bg-sky-500/15 border border-sky-400/30 text-sky-300">
                  Gemini
                </span>
              </div>
            </StaggerCard>

            {/* Bento 3 - 4 cols */}
            <StaggerCard className="lg:col-span-4 glass-card p-6 flex flex-col justify-between gap-4">
              <div>
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-300 mb-4">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-display font-bold text-white mb-2">
                  Security &amp; Eligibility Gates
                </h3>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  RFC 9309 robots checks, prompt-injection stripping, canonical deduplication, plus
                  work-authorization, language, and deadline veto gates.
                </p>
              </div>
              <div className="flex items-center gap-2 pt-3 border-t border-white/[0.06]">
                <GateBadge label="Elig" verdict="PASS" />
                <GateBadge label="Lang" verdict="PASS" />
              </div>
            </StaggerCard>

            {/* Bento 4 - 4 cols */}
            <StaggerCard className="lg:col-span-4 glass-card p-6 flex flex-col justify-between gap-4">
              <div>
                <div className="w-10 h-10 rounded-xl bg-violet-500/15 border border-violet-400/30 flex items-center justify-center text-violet-300 mb-4">
                  <FileText className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-display font-bold text-white mb-2">
                  ATS &amp; Application Assistant
                </h3>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  ATS keyword gap reports, cliché/echo-trap detection, tailored 1-page Markdown CVs,
                  personalized cover letters, and hiring critiques.
                </p>
              </div>
              <div className="text-xs font-mono text-indigo-300 pt-3 border-t border-white/[0.06]">
                Grounded facts • Zero hallucinated skills
              </div>
            </StaggerCard>

            {/* Bento 5 - 4 cols */}
            <StaggerCard className="lg:col-span-4 glass-card p-6 flex flex-col justify-between gap-4">
              <div>
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-300 mb-4">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-display font-bold text-white mb-2">
                  Bulk Tracker &amp; Excel Export
                </h3>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  Save all filtered listings to Kanban/Table tracker in one click and export styled
                  `.xlsx` spreadsheets with clickable direct apply links.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs font-mono text-emerald-300 pt-3 border-t border-white/[0.06]">
                <CheckCircle2 className="w-3.5 h-3.5" /> Formula-safe CSV &amp; XLSX
              </div>
            </StaggerCard>
          </StaggerGrid>
        </div>
      </section>

      {/* STICKY PIPELINE SHOWCASE */}
      <StickyPipelineShowcase />

      {/* ARCHITECTURE SUMMARY */}
      <section
        id="architecture"
        className="relative py-24 sm:py-28 px-4 sm:px-8 border-b border-white/[0.06]"
      >
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <ScrollReveal className="lg:col-span-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] mb-3.5">
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-400" />
              <span className="font-mono text-[11px] text-zinc-300">Engineering Stack</span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-display font-bold text-white mb-4 tracking-tight">
              Built like production infrastructure, not a UI mockup
            </h2>
            <p className="text-zinc-400 leading-relaxed mb-6">
              Every button hits a validated API route backed by SQLite WAL persistence, background
              worker execution, deterministic fallbacks when API quotas run out, and transparent
              eligibility scoring.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/auth" className="btn-accent px-6 py-3 text-xs">
                <Layers className="w-4 h-4" />
                <span>Launch Workspace</span>
              </Link>
              <Link href="/roadmap" className="btn-secondary px-6 py-3 text-xs">
                <TrendingUp className="w-4 h-4 text-indigo-300" />
                <span>Skill-Gap Roadmap</span>
              </Link>
            </div>
          </ScrollReveal>

          <ScrollReveal delay={0.12} className="lg:col-span-6">
            <div className="glass-card p-6 sm:p-7 border border-white/[0.09] font-mono text-xs flex flex-col gap-3">
              {[
                ["Frontend", "Next.js 15 App Router • React 19 • Lenis • Framer Motion"],
                ["Database", "SQLite WAL (node:sqlite) • Multi-tenant schema"],
                ["Discovery", "Firecrawl v2 + Greenhouse / Lever / Ashby / Remotive / Arbeitnow"],
                ["AI Chain", "Groq → OpenRouter → Gemini + Deterministic Fallback"],
                ["Exports", "Formula-Safe CSV & ExcelJS (.xlsx) w/ Hyperlinks"],
                ["Security", "scrypt + SHA-256 Sessions • AES-256-GCM Keys • posting_guard"],
              ].map(([k, v]) => (
                <div
                  key={k}
                  className="flex flex-col sm:flex-row sm:items-center justify-between py-2.5 border-b border-white/[0.06] last:border-b-0 gap-1"
                >
                  <span className="text-zinc-400">{k}</span>
                  <span className="text-zinc-200">{v}</span>
                </div>
              ))}
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* MINIMAL CTA FOOTER */}
      <footer className="py-16 px-4 sm:px-8 text-center">
        <div className="max-w-3xl mx-auto">
          <h3 className="text-2xl sm:text-3xl font-display font-bold text-white tracking-tight mb-3">
            Ready to accelerate your next application cycle?
          </h3>
          <p className="text-sm text-zinc-400 mb-7">
            Upload your resume, discover verified internships or full-time roles, and export your
            shortlist in seconds.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link href="/auth" className="btn-primary px-7 py-3 text-xs">
              Get Started Now
            </Link>
            <Link href="/discover" className="btn-secondary px-7 py-3 text-xs">
              Browse Discovery Hub
            </Link>
          </div>
          <p className="mt-10 text-[11px] font-mono text-zinc-600">
            InternOps • Dual-Mode Internship &amp; Job Intelligence Platform
          </p>
        </div>
      </footer>
    </div>
  );
}
