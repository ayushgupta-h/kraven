"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  BookmarkPlus,
  ExternalLink,
  FileText,
  Mail,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { AmbientBackdrop } from "@/components/chrome/AmbientBackdrop";
import { GateBadge, LoadingSkeleton, ScoreRing } from "@/components/ui/SharedUi";

export default function InternshipDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<{
    internship: Record<string, unknown> & {
      id: string;
      title: string;
      company: string;
      location: string;
      region: string;
      workMode: string;
      stipendText: string;
      duration: string;
      deadline: string | null;
      sourceName: string;
      sourceUrl: string;
      applyUrl: string;
      contactEmail: string;
      experienceLevel: string;
      eligibilityNotes: string;
      academicRequirement: string;
      domainTags: string[];
      requiredSkills: string[];
      guardVerdict: string;
      guardFlags: string[];
      cleanedDescription: string;
      status: string;
    };
    match: {
      overallScore: number;
      fitBand: string;
      technicalScore: number;
      eligibilityScore: number;
      domainScore: number;
      logisticsScore: number;
      eligibilityGate: string;
      eligibilityReason: string;
      languageGate: string;
      languageReason: string;
      deadlineGate: string;
      matchingSkills: string[];
      missingSkills: string[];
      strengths: string[];
      gaps: string[];
      explanation: string;
      aiProvider: string;
    } | null;
    application: { id: string; status: string } | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);

  const load = async () => {
    const res = await fetch(`/api/internships/${id}`);
    if (res.status === 401) {
      router.push("/auth");
      return;
    }
    if (res.ok) {
      setData(await res.json());
    }
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, [id]);

  const reEvaluate = async () => {
    setEvaluating(true);
    await fetch("/api/match/evaluate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ internshipId: id, useAi: true }),
    });
    await load();
    setEvaluating(false);
  };

  const track = async (status: "saved" | "applied") => {
    await fetch("/api/applications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ internshipId: id, status }),
    });
    await load();
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#09090B] pt-28 px-4 sm:px-8 max-w-6xl mx-auto">
        <LoadingSkeleton rows={3} />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-[#09090B] pt-28 px-4 text-center text-zinc-400">
        Opportunity not found.
      </div>
    );
  }

  const { internship, match, application } = data;

  return (
    <div className="relative min-h-screen bg-[#09090B] pt-28 pb-20 overflow-hidden">
      <AmbientBackdrop />
      <div className="max-w-6xl mx-auto px-4 sm:px-8 relative z-10">
        <Link
          href="/discover"
          className="inline-flex items-center gap-1.5 text-xs font-mono text-zinc-400 hover:text-white mb-6 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Discovery Hub
        </Link>

        <div className="glass-card p-6 sm:p-8 border border-white/[0.1] mb-8">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
            <div className="flex items-start gap-4">
              <ScoreRing score={match?.overallScore} />
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                  <span className="text-[11px] font-mono text-indigo-300">
                    {internship.company} • {internship.sourceName}
                  </span>
                  <span className="text-[11px] font-mono text-zinc-500">
                    Guard: {internship.guardVerdict.toUpperCase()}
                  </span>
                </div>
                <h1 className="text-2xl sm:text-4xl font-display font-bold text-white tracking-tight">
                  {internship.title}
                </h1>
                <p className="text-xs font-mono text-zinc-300 mt-2.5 leading-relaxed">
                  {internship.location} ({internship.region}) • {internship.workMode.toUpperCase()} •{" "}
                  Compensation: {internship.stipendText} • Duration: {internship.duration} •
                  Deadline: {internship.deadline ?? "Not specified"}
                </p>
                {internship.contactEmail && (
                  <p className="text-xs font-mono text-sky-300 mt-1.5 inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5" /> Contact Email: {internship.contactEmail}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5 shrink-0">
              <button
                onClick={() => void reEvaluate()}
                disabled={evaluating}
                className="btn-secondary px-4 py-2.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${evaluating ? "animate-spin" : ""}`} />
                {evaluating ? "Scoring..." : "Evaluate Fit"}
              </button>
              <button
                onClick={() => void track(application ? "applied" : "saved")}
                className="btn-secondary px-4 py-2.5"
              >
                <BookmarkPlus className="w-3.5 h-3.5 text-indigo-400" />
                {application ? `Tracked (${application.status})` : "Save to Tracker"}
              </button>
              <a
                href={internship.applyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary px-5 py-2.5"
              >
                Apply at Source <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          <div className="mt-6 pt-5 border-t border-white/[0.07] flex flex-wrap gap-2.5">
            <Link
              href={`/assistant?internshipId=${internship.id}`}
              className="btn-secondary py-2 px-3.5 text-xs font-mono"
            >
              <FileText className="w-3.5 h-3.5 text-indigo-400" /> Tailor Resume, Cover Letter &amp; ATS
            </Link>
            <Link
              href={`/interview?internshipId=${internship.id}`}
              className="btn-secondary py-2 px-3.5 text-xs font-mono"
            >
              <MessageSquare className="w-3.5 h-3.5 text-sky-400" /> Practice Mock Interview
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7">
          {/* Left: Transparent Match & Gates */}
          <div className="lg:col-span-5 flex flex-col gap-5">
            <div className="glass-card p-6 border border-white/[0.09]">
              <div className="flex items-center justify-between mb-4 pb-3 border-b border-white/[0.06]">
                <span className="text-xs font-display font-semibold text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-indigo-400" /> Transparent Fit &amp; Gates
                </span>
                {match && <span className="text-[11px] font-mono text-zinc-400">{match.fitBand}</span>}
              </div>

              {!match ? (
                <p className="text-xs text-zinc-400">
                  Click &ldquo;Evaluate Fit&rdquo; above to score this opportunity against your profile.
                </p>
              ) : (
                <div className="flex flex-col gap-4">
                  <div className="flex flex-wrap gap-2">
                    <GateBadge label="Eligibility" verdict={match.eligibilityGate} />
                    <GateBadge label="Language" verdict={match.languageGate} />
                    <GateBadge label="Deadline" verdict={match.deadlineGate} />
                  </div>
                  <p className="text-xs text-zinc-300 leading-relaxed">{match.explanation}</p>
                  <p className="text-[11px] font-mono text-zinc-400">
                    Gate Note: {match.eligibilityReason}
                  </p>

                  {/* 4-pillar bars */}
                  <div className="grid grid-cols-2 gap-3 pt-2">
                    {[
                      { label: "Technical (35%)", val: match.technicalScore },
                      { label: "Eligibility (25%)", val: match.eligibilityScore },
                      { label: "Domain (25%)", val: match.domainScore },
                      { label: "Logistics (15%)", val: match.logisticsScore },
                    ].map((b) => (
                      <div
                        key={b.label}
                        className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06]"
                      >
                        <div className="flex justify-between text-[10px] font-mono text-zinc-400 mb-1.5">
                          <span>{b.label}</span>
                          <span className="text-white font-semibold tabular-nums">{b.val}</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-sky-400"
                            style={{ width: `${b.val}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div>
                    <span className="text-[10px] font-mono text-emerald-300 uppercase block mb-1.5">
                      Matching Skills
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {match.matchingSkills.length > 0 ? (
                        match.matchingSkills.map((s, idx) => (
                          <span
                            key={`${s}-${idx}`}
                            className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/25 text-[10px] font-mono text-emerald-300"
                          >
                            {s}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-zinc-500">None detected yet</span>
                      )}
                    </div>
                  </div>

                  <div>
                    <span className="text-[10px] font-mono text-amber-300 uppercase block mb-1.5">
                      Missing / Gap Skills
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {match.missingSkills.length > 0 ? (
                        match.missingSkills.map((s, idx) => (
                          <span
                            key={`${s}-${idx}`}
                            className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/25 text-[10px] font-mono text-amber-300"
                          >
                            {s}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-zinc-500">No major gaps detected</span>
                      )}
                    </div>
                  </div>

                  <div className="text-[10px] font-mono text-zinc-500 pt-2 border-t border-white/[0.06]">
                    Scored by: {match.aiProvider}
                  </div>
                </div>
              )}
            </div>

            <div className="glass-card p-6 border border-white/[0.08]">
              <h3 className="text-xs font-display font-semibold uppercase tracking-wider text-white mb-3">
                Extracted Eligibility &amp; Academic Notes
              </h3>
              <p className="text-xs text-zinc-400 mb-2 leading-relaxed">
                <span className="text-zinc-200 font-semibold">Work Rights:</span>{" "}
                {internship.eligibilityNotes}
              </p>
              <p className="text-xs text-zinc-400 leading-relaxed">
                <span className="text-zinc-200 font-semibold">Academic:</span>{" "}
                {internship.academicRequirement}
              </p>
            </div>
          </div>

          {/* Right: Sanitized Description */}
          <div className="lg:col-span-7 glass-card p-6 sm:p-7 border border-white/[0.08]">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-white/[0.06]">
              <h2 className="text-sm font-display font-semibold text-white">
                Sanitized Posting Description
              </h2>
              <a
                href={internship.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-mono text-indigo-300 hover:underline inline-flex items-center gap-1"
              >
                Source URL <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            {internship.guardFlags.length > 0 && (
              <div className="mb-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] font-mono text-amber-300">
                Posting Guard Report: {internship.guardFlags.join(" | ")}
              </div>
            )}
            <div
              data-lenis-prevent
              className="text-xs sm:text-sm text-zinc-300 font-sans leading-relaxed whitespace-pre-wrap max-h-[680px] overflow-y-auto pr-2"
            >
              {internship.cleanedDescription}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
