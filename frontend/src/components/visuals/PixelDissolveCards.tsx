import { Link } from "react-router-dom";
import { ArrowRight, Code2, Cpu, FlaskConical, GraduationCap } from "lucide-react";

const TRACK_CARDS = [
  {
    badge: "AI & ML",
    title: "AI & Generative ML Interns",
    caption: "Targets PyTorch, RAG, LLM evaluation, and applied research internships across top labs.",
    href: "/discover",
    Icon: Cpu,
    alwaysMosaic: false,
    accentGradient: "from-[#121933] via-[#090B12] to-black",
  },
  {
    badge: "Full-Stack",
    title: "Full-Stack & Backend Systems",
    caption: "Matches React, TypeScript, Python, FastAPI, and cloud infrastructure student openings.",
    href: "/discover",
    Icon: Code2,
    alwaysMosaic: true,
    accentGradient: "from-[#0E1730] via-[#090B12] to-black",
  },
  {
    badge: "Research",
    title: "University & Corporate Labs",
    caption: "Evaluates academic degree constraints, publications, and work-rights eligibility gates.",
    href: "/roadmap",
    Icon: FlaskConical,
    alwaysMosaic: false,
    accentGradient: "from-[#151828] via-[#090B12] to-black",
  },
  {
    badge: "New Grad",
    title: "Early-Career & New Grad",
    caption: "Switch globally to Jobs Only mode for entry-level engineering roles and mock interviews.",
    href: "/interview",
    Icon: GraduationCap,
    alwaysMosaic: false,
    accentGradient: "from-[#121624] via-[#090B12] to-black",
  },
] as const;

// Deterministic scattered cobalt mosaic pattern matching frame 00:11 of reference video
const MOSAIC_CELLS = Array.from({ length: 64 }, (_, i) => {
  const row = Math.floor(i / 8);
  const col = i % 8;
  const active =
    (row === 1 && (col === 2 || col === 5)) ||
    (row === 2 && (col >= 1 && col <= 6 && col !== 3)) ||
    (row === 3 && (col === 2 || col === 3 || col === 5 || col === 6)) ||
    (row === 4 && (col === 1 || col === 4 || col === 5)) ||
    (row === 5 && (col === 3 || col === 6));
  const bright = (row + col) % 3 === 0;
  return { id: i, active, bright, delayMs: ((row * 7 + col * 11) % 6) * 30 };
});

export function PixelDissolveCards() {
  return (
    <section
      id="tracks"
      className="py-24 sm:py-32 px-4 sm:px-8 max-w-7xl mx-auto border-t border-white/[0.08]"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-12">
        <h2 className="text-4xl sm:text-5xl font-display font-bold tracking-[-0.035em] leading-[1.08] text-white max-w-md">
          Built for every career track
        </h2>
        <Link to="/discover" className="btn-secondary px-4 py-2 self-start sm:self-auto">
          Explore Discovery
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {TRACK_CARDS.map((card) => {
          const Icon = card.Icon;
          return (
            <Link key={card.title} to={card.href} className="group block focus:outline-none">
              <div
                className={`relative aspect-[3/4] rounded-xl border border-white/[0.1] bg-gradient-to-b ${card.accentGradient} overflow-hidden flex items-center justify-center p-6 transition-all duration-300 group-hover:border-[#3B82F6]/60`}
              >
                {/* Subtle Background Geometric Grid */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-dot-matrix opacity-50 transition-opacity duration-300 group-hover:opacity-25"
                />

                {/* Central Track Emblem + Bold Wordmark */}
                <div className="relative z-10 text-center space-y-3 transition-transform duration-300 group-hover:scale-105">
                  <div className="mx-auto w-12 h-12 rounded-xl bg-white/[0.06] border border-white/15 flex items-center justify-center text-white">
                    <Icon className="w-6 h-6" />
                  </div>
                  <div className="text-2xl font-display font-bold tracking-tight text-white">
                    {card.badge}
                  </div>
                </div>

                {/* Signature Cobalt Pixel-Mosaic Dissolve Overlay */}
                <div
                  aria-hidden="true"
                  className={`absolute inset-0 grid grid-cols-8 grid-rows-8 pointer-events-none transition-opacity duration-300 ${
                    card.alwaysMosaic
                      ? "opacity-65 group-hover:opacity-100"
                      : "opacity-0 group-hover:opacity-95"
                  }`}
                >
                  {MOSAIC_CELLS.map((cell) => (
                    <div
                      key={cell.id}
                      style={{ transitionDelay: `${cell.delayMs}ms` }}
                      className={`transition-all duration-300 ${
                        cell.active
                          ? cell.bright
                            ? "bg-[#2055FF]"
                            : "bg-[#3B82F6]/80"
                          : "bg-transparent"
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="mt-4 space-y-1">
                <div className="flex items-center justify-between text-sm font-display font-semibold text-white group-hover:text-[#60A5FA] transition-colors">
                  <span>{card.title}</span>
                  <ArrowRight className="w-3.5 h-3.5 opacity-60 group-hover:translate-x-0.5 group-hover:opacity-100 transition-all" />
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">{card.caption}</p>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
