"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BookOpen, Layers, RefreshCw, Sparkles, TrendingUp } from "lucide-react";
import { AmbientBackdrop } from "@/components/chrome/AmbientBackdrop";
import { usePlatformMode } from "@/components/chrome/PlatformModeProvider";
import { EmptyState, LoadingSkeleton, SectionHeader } from "@/components/ui/SharedUi";
import { ScrollReveal, StaggerCard, StaggerGrid } from "@/components/motion/ScrollPrimitives";

interface Snapshot {
  id: string;
  analyzedCount: number;
  excludedVetoedCount: number;
  missingSkills: Array<{
    skill: string;
    demandCount: number;
    priority: string;
    relatedRoles: string[];
  }>;
  roadmap: Array<{
    phase: string;
    duration: string;
    focusSkills: string[];
    outcomes: string[];
    resources: string[];
  }>;
  recommendedProjects: Array<{
    title: string;
    skillsCovered: string[];
    description: string;
    deliverable: string;
  }>;
  aiProvider: string;
  createdAt: string;
}

export default function RoadmapPage() {
  const router = useRouter();
  const { mode, plural } = usePlatformMode();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);

  useEffect(() => {
    setLoading(true);
    setSnapshot(null);
    fetch(`/api/roadmap?type=${mode}`)
      .then((res) => {
        if (res.status === 401) {
          router.push("/auth");
          return null;
        }
        return res.json();
      })
      .then((d) => {
        if (d?.snapshot) setSnapshot(d.snapshot);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [router, mode]);

  const runAnalysis = async () => {
    setAnalyzing(true);
    const res = await fetch("/api/roadmap/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ opportunityType: mode }),
    });
    const d = await res.json();
    if (d.snapshot) setSnapshot(d.snapshot);
    setAnalyzing(false);
  };

  const maxDemand = Math.max(
    1,
    ...(snapshot?.missingSkills.map((m) => m.demandCount) || [1])
  );

  return (
    <div className="relative min-h-screen bg-[#09090B] pt-28 pb-20 overflow-hidden">
      <AmbientBackdrop />
      <div className="max-w-7xl mx-auto px-4 sm:px-8 relative z-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <SectionHeader
            eyebrow="Upskill Engine"
            title="Skill Gap & Learning Roadmap"
            subtitle={`Aggregates missing skills across your saved & eligible ranked ${plural.toLowerCase()} (≥45 fit, excluding vetoed roles) into a prioritized heatmap and study plan.`}
          />
          <button
            onClick={() => void runAnalysis()}
            disabled={analyzing}
            className="mb-2 md:mb-8 btn-primary px-5 py-3 shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${analyzing ? "animate-spin" : ""}`} />
            <span>{analyzing ? "Analyzing Gaps..." : "Generate Skill Gap Roadmap"}</span>
          </button>
        </div>

        {loading ? (
          <LoadingSkeleton rows={4} />
        ) : !snapshot ? (
          <EmptyState
            icon={<TrendingUp className="w-5 h-5" />}
            title="No Skill Gap Snapshot Yet"
            description={`Discover & rank ${plural.toLowerCase()} first, then click 'Generate Skill Gap Roadmap' to analyze missing skills across your target roles.`}
            actionLabel="Generate Roadmap Now"
            onAction={() => void runAnalysis()}
          />
        ) : (
          <div className="flex flex-col gap-7">
            <div className="glass-card p-4 sm:p-5 border border-white/[0.08] flex flex-wrap items-center justify-between gap-4 text-xs font-mono">
              <span className="text-emerald-300">
                Analyzed {snapshot.analyzedCount} eligible target {plural.toLowerCase()}
              </span>
              <span className="text-amber-300">
                Excluded {snapshot.excludedVetoedCount} vetoed role(s) (Eligibility/Language FAIL)
              </span>
              <span className="text-zinc-400">Synthesized via: {snapshot.aiProvider}</span>
            </div>

            {/* Missing Skills Heatmap */}
            <div className="glass-card p-6 sm:p-7 border border-white/[0.09]">
              <h2 className="text-sm font-display font-semibold text-white mb-5">
                Missing Skills Frequency Heatmap
              </h2>
              {snapshot.missingSkills.length === 0 ? (
                <p className="text-xs text-zinc-400">
                  No missing skills detected across your analyzed roles yet—discover or save more
                  roles to surface deeper gaps.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {snapshot.missingSkills.map((m) => (
                    <div
                      key={m.skill}
                      className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.06]"
                    >
                      <div className="flex items-center justify-between text-xs mb-2">
                        <span className="font-display font-semibold text-white">{m.skill}</span>
                        <span
                          className={`text-[10px] font-mono px-2 py-0.5 rounded-full ${
                            m.priority === "Critical"
                              ? "bg-rose-500/15 text-rose-300"
                              : m.priority === "High"
                              ? "bg-amber-500/15 text-amber-300"
                              : "bg-indigo-500/15 text-indigo-300"
                          }`}
                        >
                          {m.priority} • {m.demandCount} role(s)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-white/[0.08] overflow-hidden mb-2">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-sky-400"
                          style={{ width: `${(m.demandCount / maxDemand) * 100}%` }}
                        />
                      </div>
                      <p className="text-[10px] font-mono text-zinc-400 truncate">
                        Seen in: {m.relatedRoles.join(" | ")}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Phased Learning Roadmap */}
            <ScrollReveal>
              <h2 className="text-sm font-display font-semibold text-white mb-4 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-sky-400" /> Personalized Learning Phases
              </h2>
              <StaggerGrid className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {snapshot.roadmap.map((phase, i) => (
                  <StaggerCard key={i} className="glass-card-gold p-6 border border-white/[0.08]">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-base font-display font-semibold text-white">
                        {phase.phase}
                      </h3>
                      <span className="text-[11px] font-mono text-sky-300">{phase.duration}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 mb-4">
                      {phase.focusSkills.map((s) => (
                        <span
                          key={s}
                          className="px-2 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-400/25 text-[10px] font-mono text-indigo-200"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                    <ul className="list-disc pl-4 text-xs text-zinc-300 space-y-1 mb-4 leading-relaxed">
                      {phase.outcomes.map((o, idx) => (
                        <li key={idx}>{o}</li>
                      ))}
                    </ul>
                    <div className="pt-3 border-t border-white/[0.06] text-[11px] font-mono text-zinc-400">
                      Resources: {phase.resources.join(" • ")}
                    </div>
                  </StaggerCard>
                ))}
              </StaggerGrid>
            </ScrollReveal>

            {/* Recommended Projects */}
            <ScrollReveal>
              <h2 className="text-sm font-display font-semibold text-white mb-4 flex items-center gap-2">
                <Layers className="w-4 h-4 text-indigo-400" /> Recommended Portfolio Projects
              </h2>
              <StaggerGrid className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {snapshot.recommendedProjects.map((p, i) => (
                  <StaggerCard key={i} className="glass-card-emerald p-6 border border-white/[0.08]">
                    <div className="flex items-center gap-2 text-indigo-300 text-[10px] font-mono uppercase mb-2">
                      <Sparkles className="w-3.5 h-3.5" /> Portfolio Build {i + 1}
                    </div>
                    <h3 className="text-base font-display font-semibold text-white mb-2">
                      {p.title}
                    </h3>
                    <p className="text-xs text-zinc-300 leading-relaxed mb-4">{p.description}</p>
                    <div className="flex flex-wrap gap-1.5 mb-3">
                      {p.skillsCovered.map((s) => (
                        <span
                          key={s}
                          className="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-[10px] font-mono text-zinc-300"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                    <p className="text-[11px] font-mono text-emerald-300 border-t border-white/[0.06] pt-3">
                      Deliverable: {p.deliverable}
                    </p>
                  </StaggerCard>
                ))}
              </StaggerGrid>
            </ScrollReveal>
          </div>
        )}
      </div>
    </div>
  );
}
