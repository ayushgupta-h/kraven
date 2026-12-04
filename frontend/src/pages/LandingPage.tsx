import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Compass, Crosshair, Github, Printer } from "lucide-react";
import { AnimatedCounter, ScrollReveal } from "@/components/motion/ScrollPrimitives";
import { ContextLayerGrid } from "@/components/visuals/ContextLayerGrid";
import { HeroAppShowcase } from "@/components/visuals/HeroAppShowcase";
import { OrbitalProcessingEngine } from "@/components/visuals/OrbitalProcessingEngine";
import { PixelDissolveCards } from "@/components/visuals/PixelDissolveCards";
import { ScaleBentoGrid } from "@/components/visuals/ScaleBentoGrid";
import { WireframeGlobeShowcase } from "@/components/visuals/WireframeGlobeShowcase";

const SOURCE_LOGOS = [
  "Greenhouse",
  "Lever",
  "Ashby",
  "Remotive",
  "Arbeitnow",
  "Firecrawl",
  "Groq",
  "Gemini",
  "Supabase",
];

const FOOTER_COLUMNS = [
  {
    heading: "PLATFORM",
    links: [
      { label: "Dashboard", to: "/dashboard" },
      { label: "Discovery Hub", to: "/discover" },
      { label: "Application Studio", to: "/assistant" },
      { label: "Mock Interviews", to: "/interview" },
      { label: "Application Tracker", to: "/tracker" },
      { label: "Skill Roadmap", to: "/roadmap" },
    ],
  },
  {
    heading: "WORKFLOWS",
    links: [
      { label: "AI & ML Interns", to: "/discover" },
      { label: "Full-Stack Roles", to: "/discover" },
      { label: "Research Labs", to: "/roadmap" },
      { label: "Resume Tailoring", to: "/assistant" },
      { label: "ATS Keyword Check", to: "/assistant" },
    ],
  },
  {
    heading: "SOURCES",
    links: [
      { label: "Greenhouse ATS", to: "/discover" },
      { label: "Lever ATS", to: "/discover" },
      { label: "Ashby ATS", to: "/discover" },
      { label: "Remotive Remote", to: "/discover" },
      { label: "Arbeitnow EU", to: "/discover" },
      { label: "Firecrawl Web", to: "/discover" },
    ],
  },
  {
    heading: "AI ENGINE",
    links: [
      { label: "Groq Inference", to: "/settings" },
      { label: "OpenRouter Failover", to: "/settings" },
      { label: "Gemini 2.5 Flash", to: "/settings" },
      { label: "4-Pillar Scoring", to: "/dashboard" },
      { label: "Interview Evaluator", to: "/interview" },
    ],
  },
  {
    heading: "SECURITY",
    links: [
      { label: "Supabase Postgres RLS", to: "/auth" },
      { label: "Google OAuth PKCE", to: "/auth" },
      { label: "AES-256-GCM Vault", to: "/settings" },
      { label: "RFC 9309 Robots Guard", to: "/discover" },
      { label: "Posting Sanitization", to: "/discover" },
    ],
  },
  {
    heading: "WORKSPACE",
    links: [
      { label: "Profile Studio", to: "/profile" },
      { label: "Provider Settings", to: "/settings" },
      { label: "Sign In / Register", to: "/auth" },
      { label: "Export Excel (.xlsx)", to: "/tracker" },
      { label: "Export Formula-Safe CSV", to: "/tracker" },
    ],
  },
] as const;

export default function LandingPage() {
  const prefersReduced = useReducedMotion();

  return (
    <div className="relative min-h-screen bg-black text-zinc-100 overflow-x-clip">
      {/* Subtle Top Horizon Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[80vw] max-w-[1000px] h-[360px] rounded-full blur-3xl opacity-70"
        style={{
          background:
            "radial-gradient(ellipse at center, rgba(32,85,255,0.14) 0%, rgba(59,130,246,0.04) 48%, transparent 75%)",
        }}
      />

      {/* 1. HERO SECTION */}
      <section className="relative pt-32 sm:pt-36 pb-20 px-4 sm:px-8 max-w-7xl mx-auto">
        <div className="text-center max-w-4xl mx-auto">
          <motion.h1
            initial={prefersReduced ? undefined : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            className="text-5xl sm:text-6xl lg:text-[74px] font-display font-bold tracking-[-0.04em] leading-[1.02] text-white"
          >
            Feed the{" "}
            <motion.span
              aria-hidden="true"
              animate={prefersReduced ? undefined : { y: [0, -5, 0] }}
              transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
              className="inline-flex align-middle mx-1 w-12 h-12 sm:w-14 sm:h-14 rounded-xl border border-white/20 bg-gradient-to-b from-zinc-200 to-zinc-500 items-center justify-center shadow-[0_12px_30px_rgba(32,85,255,0.35)]"
            >
              <Printer className="w-6 h-6 sm:w-7 sm:h-7 text-zinc-900" />
            </motion.span>
            <br />
            career machine
          </motion.h1>

          <motion.p
            initial={prefersReduced ? undefined : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            className="mt-5 text-sm sm:text-base text-zinc-400 max-w-2xl mx-auto leading-relaxed"
          >
            InternOps aggregates live ATS feeds, runs deterministic eligibility &amp; prompt-injection guards, scores 4-pillar candidate fit, and tailors ATS resumes &amp; mock interviews inside one workspace.
          </motion.p>

          <motion.div
            initial={prefersReduced ? undefined : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="mt-7 flex flex-wrap items-center justify-center gap-3"
          >
            <Link to="/auth" className="btn-primary px-5 py-2.5">
              <span>Launch Workspace</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link to="/discover" className="btn-secondary px-5 py-2.5">
              Explore Discovery
            </Link>
          </motion.div>
        </div>

        {/* Monochrome Trust Logo Strip */}
        <div className="mt-14 pt-6 border-t border-white/[0.06] flex flex-wrap items-center justify-center gap-x-8 gap-y-3">
          {SOURCE_LOGOS.map((name) => (
            <span
              key={name}
              className="text-xs sm:text-sm font-display font-semibold tracking-tight text-zinc-500 hover:text-zinc-200 transition-colors select-none"
            >
              {name}
            </span>
          ))}
        </div>

        {/* Interactive Scroll-Tilted App Frame + Career Match Twin */}
        <HeroAppShowcase />
      </section>

      {/* 2. CONTEXT LAYER SPLIT & 5x4 ICON GRID */}
      <ContextLayerGrid />

      {/* 3. EDITORIAL IMPACT SPLIT: ELECTRIC COBALT CARD + INSTRUMENT SERIF STAT */}
      <section className="py-20 sm:py-24 px-4 sm:px-8 max-w-7xl mx-auto border-t border-white/[0.08]">
        <ScrollReveal>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* 8-Column Cobalt Editorial Block */}
            <div className="lg:col-span-8 rounded-xl bg-[#2055FF] p-8 sm:p-11 flex flex-col justify-between shadow-[0_24px_64px_-20px_rgba(32,85,255,0.5)]">
              <p className="text-xl sm:text-2xl lg:text-[26px] font-display font-medium text-white leading-snug tracking-tight">
                &ldquo;Stop wasting hours across fragmented portals and expired links. InternOps turns every live ATS board and job listing into verified, scored opportunities with grounded resume edits ready before you apply.&rdquo;
              </p>
              <div className="mt-10 flex items-center justify-between gap-4 pt-6 border-t border-white/20">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-white/15 border border-white/25 flex items-center justify-center">
                    <Compass className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <div className="text-sm font-display font-semibold text-white">
                      Kraven Career Intelligence
                    </div>
                    <div className="text-xs font-mono text-blue-100/80">
                      Internships &amp; Full-Time Dual Workspace
                    </div>
                  </div>
                </div>
                <span className="hidden sm:inline-block font-mono text-xs uppercase tracking-widest text-blue-100">
                  VERIFIED PIPELINE
                </span>
              </div>
            </div>

            {/* 4-Column Dark Dot-Matrix Stat Block */}
            <div className="lg:col-span-4 rounded-xl border border-white/[0.09] bg-dot-matrix bg-[#0B0C10] p-8 sm:p-10 flex flex-col justify-between">
              <div className="pt-2">
                <div className="flex items-baseline gap-2 text-white">
                  <span className="text-3xl font-mono text-[#3B82F6] font-bold">+</span>
                  <span className="font-serif text-7xl sm:text-8xl tracking-tight leading-none">
                    <AnimatedCounter value={6} /> Feeds
                  </span>
                </div>
              </div>
              <div className="mt-10 pt-5 border-t border-white/[0.08]">
                <div className="text-sm font-display font-semibold text-white">
                  Live ATS &amp; open web crawlers
                </div>
                <p className="mt-1.5 text-xs text-zinc-400 leading-relaxed">
                  Greenhouse, Lever, Ashby, Remotive, Arbeitnow, and Firecrawl scored per run by AI.
                </p>
              </div>
            </div>
          </div>
        </ScrollReveal>
      </section>

      {/* 4. ORBITAL DATA PROCESSING ENGINE */}
      <OrbitalProcessingEngine />

      {/* 5. SCROLL-PINNED 3D WIREFRAME GLOBE & STEPPER */}
      <WireframeGlobeShowcase />

      {/* 6. SCALE & SECURITY BENTO GRID */}
      <ScaleBentoGrid />

      {/* 7. CAREER TRACKS PIXEL-MOSAIC DISSOLVE CARDS */}
      <PixelDissolveCards />

      {/* 8. CLOSING MEGA-CTA ("Don't guess") & 6-COLUMN ARCHITECTURAL FOOTER */}
      <section className="pt-24 pb-20 px-4 sm:px-8 max-w-7xl mx-auto border-t border-white/[0.08] text-center">
        <ScrollReveal>
          <h2 className="text-5xl sm:text-7xl font-display font-bold tracking-[-0.04em] text-white">
            Don&apos;t{" "}
            <motion.span
              aria-hidden="true"
              animate={prefersReduced ? undefined : { rotate: [0, 12, -10, 0] }}
              transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
              className="inline-flex align-middle mx-1 w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-gradient-to-br from-[#2055FF] to-[#0B0C10] border border-[#60A5FA]/50 items-center justify-center shadow-[0_0_28px_rgba(32,85,255,0.45)]"
            >
              <Crosshair className="w-6 h-6 sm:w-7 sm:h-7 text-white" />
            </motion.span>{" "}
            guess
          </h2>
          <p className="mt-4 text-sm sm:text-base text-zinc-400 max-w-md mx-auto">
            See every role scored, verify eligibility gates early, and walk into applications with tailored evidence.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link to="/auth" className="btn-primary px-6 py-2.5">
              Launch Workspace <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link to="/discover" className="btn-secondary px-6 py-2.5">
              Explore Discovery
            </Link>
          </div>
        </ScrollReveal>
      </section>

      <footer className="border-t border-white/[0.08] bg-black px-4 sm:px-8 pt-16 pb-12">
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-8 pb-14">
            {FOOTER_COLUMNS.map((col) => (
              <div key={col.heading}>
                <div className="text-[10px] font-mono tracking-[0.18em] text-zinc-500 uppercase mb-4">
                  {col.heading}
                </div>
                <ul className="space-y-2.5">
                  {col.links.map((item) => (
                    <li key={item.label}>
                      <Link
                        to={item.to}
                        className="text-xs font-sans text-zinc-300 hover:text-white transition-colors"
                      >
                        {item.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="pt-8 border-t border-white/[0.08] flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px] font-mono text-zinc-500">
            <div className="flex items-center gap-4">
              <span className="text-white font-semibold tracking-wider">KRAVEN / INTERNOPS</span>
              <span>© 2026 CAREER INTELLIGENCE WORKSPACE</span>
            </div>
            <div className="flex items-center gap-5">
              <a
                href="https://github.com/ayushgupta-h/kraven"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-zinc-400 hover:text-white transition-colors"
              >
                <Github className="w-3.5 h-3.5" />
                GitHub
              </a>
              <Link to="/discover" className="hover:text-white transition-colors">
                DISCOVER
              </Link>
              <Link to="/tracker" className="hover:text-white transition-colors">
                TRACKER
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
