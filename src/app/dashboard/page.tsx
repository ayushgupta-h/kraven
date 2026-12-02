"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  ArrowRight,
  Bell,
  Briefcase,
  Calendar,
  Compass,
  Cpu,
  FileText,
  Sparkles,
  TrendingUp,
  UserCheck,
} from "lucide-react";
import { AmbientBackdrop } from "@/components/chrome/AmbientBackdrop";
import { usePlatformMode } from "@/components/chrome/PlatformModeProvider";
import {
  EmptyState,
  GateBadge,
  LoadingSkeleton,
  ScoreRing,
  SectionHeader,
} from "@/components/ui/SharedUi";
import {
  AnimatedCounter,
  ScrollReveal,
  StaggerCard,
  StaggerGrid,
} from "@/components/motion/ScrollPrimitives";

interface DashboardData {
  user: { id: string; name: string; email: string };
  profileCompletenessPct: number;
  counts: {
    totalDiscovered: number;
    activeInternships: number;
    expiredInternships: number;
    scoredInternships: number;
    strongFits: number;
    trackedApplications: number;
    followUpsDue: number;
  };
  topMatches: Array<{
    id: string;
    title: string;
    company: string;
    region: string;
    workMode: string;
    stipendText: string;
    deadline: string | null;
    sourceName: string;
    overallScore: number;
    fitBand: string;
    eligibilityGate: string;
    matchingSkills: string[];
  }>;
  upcomingDeadlines: Array<{
    id: string;
    internshipId: string;
    title: string;
    company: string;
    deadline: string | null;
    status: string;
  }>;
  upcomingInterviews: Array<{
    id: string;
    title: string;
    company: string;
    nextInterviewAt: string | null;
  }>;
  jobs: Array<{
    id: string;
    type: string;
    status: string;
    progress: number;
    stageMessage: string;
    createdAt: string;
  }>;
  providerOrder: string[];
  aiLogs: Array<{
    provider: string;
    model: string;
    status: string;
    latency_ms: number;
    fallback_from: string;
    task_type: string;
    created_at: string;
  }>;
}

export default function DashboardPage() {
  const router = useRouter();
  const { mode, isJobsMode, plural } = usePlatformMode();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/dashboard?type=${mode}`)
      .then((res) => {
        if (res.status === 401) {
          router.push("/auth");
          return null;
        }
        return res.json();
      })
      .then((d) => {
        if (d) setData(d);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [router, mode]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#09090B] pt-28 pb-20 px-4 sm:px-8 max-w-7xl mx-auto">
        <LoadingSkeleton rows={4} />
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="relative min-h-screen bg-[#09090B] pt-28 pb-20 overflow-hidden">
      <AmbientBackdrop />
      <div className="max-w-7xl mx-auto px-4 sm:px-8 relative z-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <SectionHeader
            eyebrow={`Command Center • ${data.user.name}`}
            title={isJobsMode ? "Job Telemetry" : "Internship Telemetry"}
            subtitle={
              isJobsMode
                ? "Live full-time job counts, ranked eligibility & fit matches, upcoming deadlines, and multi-LLM pipeline status."
                : "Live discovery counts, ranked student fit matches, upcoming deadlines, and multi-LLM pipeline status."
            }
            accent={isJobsMode ? "gold" : "emerald"}
          />
          <div className="flex flex-wrap gap-2.5 mb-2 md:mb-8">
            <Link href="/profile" className="btn-secondary px-4 py-2.5">
              <UserCheck className="w-4 h-4 text-indigo-400" />
              Profile ({data.profileCompletenessPct}%)
            </Link>
            <Link href="/discover" className="btn-primary px-5 py-2.5">
              <Compass className="w-4 h-4" />
              Discover {plural}
            </Link>
          </div>
        </div>

        {/* 3 KPI CARDS */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-10">
          <motion.div
            whileHover={{ y: -3 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="glass-card-emerald p-6 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-display font-medium text-zinc-400">
                  Active {plural}
                </span>
                <div className="w-8 h-8 rounded-lg bg-indigo-500/15 border border-indigo-400/25 flex items-center justify-center text-indigo-300">
                  <Compass className="w-4 h-4" />
                </div>
              </div>
              <p className="text-4xl font-display font-bold text-white tracking-tight">
                <AnimatedCounter value={data.counts.activeInternships} />
              </p>
              <p className="text-xs font-mono text-zinc-500 mt-1.5">
                {data.counts.totalDiscovered} discovered • {data.counts.expiredInternships} expired
              </p>
            </div>
            <div className="mt-5 pt-3.5 border-t border-white/[0.06] flex items-center justify-between text-xs font-mono">
              <span className="text-zinc-400">Strong Fits (≥70)</span>
              <span className="font-semibold text-emerald-300 tabular-nums">
                {data.counts.strongFits}
              </span>
            </div>
          </motion.div>

          <motion.div
            whileHover={{ y: -3 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="glass-card-gold p-6 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-display font-medium text-zinc-400">
                  Tracked Pipeline
                </span>
                <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-400/25 flex items-center justify-center text-sky-300">
                  <Briefcase className="w-4 h-4" />
                </div>
              </div>
              <p className="text-4xl font-display font-bold text-white tracking-tight">
                <AnimatedCounter value={data.counts.trackedApplications} />
              </p>
              <p className="text-xs font-mono text-zinc-500 mt-1.5">
                {data.upcomingInterviews.length} upcoming interview(s)
              </p>
            </div>
            <div className="mt-5 pt-3.5 border-t border-white/[0.06] flex items-center justify-between text-xs font-mono">
              <span className="text-zinc-400">Follow-ups Due (10d+)</span>
              <span className="font-semibold text-amber-300 tabular-nums">
                {data.counts.followUpsDue}
              </span>
            </div>
          </motion.div>

          <motion.div
            whileHover={{ y: -3 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="glass-card p-6 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-display font-medium text-zinc-400">
                  AI Fallback Chain
                </span>
                <div className="w-8 h-8 rounded-lg bg-violet-500/15 border border-violet-400/25 flex items-center justify-center text-violet-300">
                  <Cpu className="w-4 h-4" />
                </div>
              </div>
              <p className="text-base font-mono font-semibold text-white tracking-tight mt-2">
                {data.providerOrder.join(" → ")}
              </p>
              <p className="text-xs font-mono text-zinc-500 mt-2">
                {data.aiLogs.length} recent orchestrator call(s)
              </p>
            </div>
            <div className="mt-5 pt-3.5 border-t border-white/[0.06] flex items-center justify-between text-xs font-mono">
              <span className="text-zinc-400">Profile Completeness</span>
              <span className="font-semibold text-indigo-300 tabular-nums">
                {data.profileCompletenessPct}%
              </span>
            </div>
          </motion.div>
        </div>

        {/* MAIN SPLIT */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-8 flex flex-col gap-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-display font-semibold text-white tracking-tight">
                {isJobsMode ? "Top Eligible Job Matches" : "Top Eligible Internship Matches"}
              </h2>
              <Link
                href="/discover"
                className="text-xs font-mono text-indigo-300 hover:text-white flex items-center gap-1 transition-colors"
              >
                View all <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {data.topMatches.length === 0 ? (
              <EmptyState
                icon={<Sparkles className="w-5 h-5" />}
                title={`No Ranked ${plural} Yet`}
                description={`Upload your resume in Profile Studio and launch a live Firecrawl + Public ATS discovery run to see eligible, scored ${plural.toLowerCase()} here.`}
                actionLabel="Launch Discovery"
                actionHref="/discover"
              />
            ) : (
              <StaggerGrid className="grid grid-cols-1 gap-3.5" stagger={0.045}>
                {data.topMatches.map((m) => (
                  <StaggerCard key={m.id} className="glass-card-emerald rounded-2xl">
                    <Link
                      href={`/internships/${m.id}`}
                      className="p-5 flex items-center justify-between gap-4 block"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <ScoreRing score={m.overallScore} />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <h3 className="text-base font-display font-semibold text-white truncate">
                              {m.title}
                            </h3>
                            <GateBadge label="Elig" verdict={m.eligibilityGate} />
                          </div>
                          <p className="text-xs text-zinc-400 font-mono">
                            <span className="text-zinc-200">{m.company}</span> • {m.region} •{" "}
                            {m.workMode} • {m.stipendText}
                          </p>
                          {m.matchingSkills.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mt-2.5">
                              {m.matchingSkills.slice(0, 5).map((s) => (
                                <span
                                  key={s}
                                  className="px-2 py-0.5 rounded-md bg-indigo-500/10 border border-indigo-400/20 text-[10px] font-mono text-indigo-200"
                                >
                                  {s}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-zinc-500 shrink-0" />
                    </Link>
                  </StaggerCard>
                ))}
              </StaggerGrid>
            )}
          </div>

          <ScrollReveal delay={0.08} className="lg:col-span-4 flex flex-col gap-5">
            {/* Deadlines & Interviews */}
            <div className="glass-card p-5 border border-white/[0.08]">
              <div className="flex items-center gap-2 mb-4 pb-3 border-b border-white/[0.06]">
                <Calendar className="w-4 h-4 text-sky-400" />
                <h3 className="text-xs font-display font-semibold tracking-wide text-white uppercase">
                  Deadlines &amp; Interviews
                </h3>
              </div>
              {data.upcomingDeadlines.length === 0 && data.upcomingInterviews.length === 0 ? (
                <p className="text-xs text-zinc-400 leading-relaxed">
                  No upcoming deadlines or interviews logged yet. Track roles in{" "}
                  <Link href="/tracker" className="text-indigo-300 hover:underline">
                    Tracker
                  </Link>
                  .
                </p>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {data.upcomingInterviews.map((iv) => (
                    <div
                      key={iv.id}
                      className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-400/25 text-xs"
                    >
                      <span className="text-[10px] font-mono text-indigo-300 uppercase block mb-0.5">
                        Interview • {iv.nextInterviewAt}
                      </span>
                      <span className="font-display font-semibold text-white">
                        {iv.company} — {iv.title}
                      </span>
                    </div>
                  ))}
                  {data.upcomingDeadlines.map((dl) => (
                    <div
                      key={dl.id}
                      className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] text-xs flex justify-between items-center gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-white truncate">{dl.company}</p>
                        <p className="text-[11px] text-zinc-400 truncate">{dl.title}</p>
                      </div>
                      <span className="text-[10px] font-mono text-amber-300 shrink-0">
                        {dl.deadline}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Background Jobs */}
            <div className="glass-card p-5 border border-white/[0.08]">
              <div className="flex items-center gap-2 mb-4 pb-3 border-b border-white/[0.06]">
                <Activity className="w-4 h-4 text-indigo-400" />
                <h3 className="text-xs font-display font-semibold tracking-wide text-white uppercase">
                  Background Workers
                </h3>
              </div>
              {data.jobs.length === 0 ? (
                <p className="text-xs text-zinc-500 font-mono">No recent jobs run.</p>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {data.jobs.slice(0, 4).map((job) => (
                    <div
                      key={job.id}
                      className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06]"
                    >
                      <div className="flex items-center justify-between text-[10px] font-mono uppercase mb-1">
                        <span className="text-zinc-300">{job.type.replace("_", " ")}</span>
                        <span
                          className={
                            job.status === "completed"
                              ? "text-emerald-400"
                              : job.status === "failed"
                              ? "text-rose-400"
                              : "text-amber-300"
                          }
                        >
                          {job.status} ({job.progress}%)
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 line-clamp-2">{job.stageMessage}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Quick Workflow Links */}
            <div className="glass-card p-5 border border-white/[0.08] flex flex-col gap-2">
              <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-wider mb-1">
                Quick Workflows
              </span>
              <Link
                href="/assistant"
                className="p-3 rounded-xl bg-white/[0.03] hover:bg-indigo-500/10 border border-white/[0.06] hover:border-indigo-400/30 flex items-center justify-between text-xs text-white transition-all"
              >
                <span className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-indigo-400" /> Tailor Resume &amp; ATS
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-zinc-500" />
              </Link>
              <Link
                href="/interview"
                className="p-3 rounded-xl bg-white/[0.03] hover:bg-indigo-500/10 border border-white/[0.06] hover:border-indigo-400/30 flex items-center justify-between text-xs text-white transition-all"
              >
                <span className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-sky-400" /> Launch AI Mock Interview
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-zinc-500" />
              </Link>
              <Link
                href="/roadmap"
                className="p-3 rounded-xl bg-white/[0.03] hover:bg-indigo-500/10 border border-white/[0.06] hover:border-indigo-400/30 flex items-center justify-between text-xs text-white transition-all"
              >
                <span className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-emerald-400" /> Skill Gap Roadmap
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-zinc-500" />
              </Link>
            </div>
          </ScrollReveal>
        </div>
      </div>
    </div>
  );
}
