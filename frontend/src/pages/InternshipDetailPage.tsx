import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  BookmarkPlus,
  Check,
  ExternalLink,
  Mail,
  ShieldAlert,
  Sparkles,
  Wand2,
} from "lucide-react";
import { AmbientBackdrop } from "../components/chrome/AmbientBackdrop";
import { GateBadge, LoadingSkeleton, ScoreRing } from "../components/ui/SharedUi";
import { apiFetch } from "../lib/api";

interface InternshipDetail {
  id: string;
  opportunityType?: "internship" | "job";
  title: string;
  company: string;
  sourceName: string;
  sourceUrl: string;
  applyUrl: string;
  domainTags: string[];
  workMode: string;
  region: string;
  location: string;
  isPaid: string;
  stipendText: string;
  duration: string;
  requiredSkills: string[];
  experienceLevel: string;
  eligibilityNotes: string;
  academicRequirement: string;
  deadline: string | null;
  isAcceptingApplications: boolean;
  status: string;
  guardVerdict: string;
  guardFlags: string[];
  cleanedDescription: string;
  contactEmail: string;
}

interface MatchEval {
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
}

export default function InternshipDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [internship, setInternship] = useState<InternshipDetail | null>(null);
  const [match, setMatch] = useState<MatchEval | null>(null);
  const [applicationStatus, setApplicationStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    const res = await apiFetch(`/api/internships/${id}`);
    if (res.status === 401) {
      navigate("/auth");
      return;
    }
    if (!res.ok) {
      setLoading(false);
      return;
    }
    const d = await res.json();
    setInternship(d.internship);
    setMatch(d.match);
    setApplicationStatus(d.application?.status || null);
    setLoading(false);
  }, [id, navigate]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleEvaluate = async () => {
    if (!id) return;
    setEvaluating(true);
    const res = await apiFetch("/api/match/evaluate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ internshipId: id, useAi: true }),
    });
    if (res.ok) {
      const d = await res.json();
      setMatch(d.match);
    }
    setEvaluating(false);
  };

  const handleSave = async () => {
    if (!id) return;
    setSaving(true);
    await apiFetch("/api/applications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ internshipId: id, status: "saved" }),
    });
    setSaving(false);
    void load();
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#09090B] pt-28 px-4 sm:px-8 max-w-6xl mx-auto">
        <LoadingSkeleton rows={4} />
      </div>
    );
  }

  if (!internship) {
    return (
      <div className="min-h-screen bg-[#09090B] pt-28 px-4 text-center text-zinc-400">
        Listing not found.{" "}
        <Link to="/discover" className="text-indigo-300 underline">
          Return to Discover
        </Link>
      </div>
    );
  }

  const isJob = internship.opportunityType === "job";

  return (
    <div className="relative min-h-screen bg-[#09090B] pt-28 pb-20 overflow-hidden">
      <AmbientBackdrop />
      <div className="max-w-6xl mx-auto px-4 sm:px-8 relative z-10">
        <Link
          to="/discover"
          className="inline-flex items-center gap-1.5 text-xs font-mono text-zinc-400 hover:text-white mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Discovery Hub
        </Link>

        {/* Header Card */}
        <div className="glass-card p-6 sm:p-8 border border-white/[0.09] mb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-start gap-5">
            <ScoreRing score={match?.overallScore} />
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <h1 className="text-2xl sm:text-3xl font-display font-bold text-white">
                  {internship.title}
                </h1>
                {match && (
                  <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-400/30 text-[11px] font-mono text-indigo-200">
                    {match.fitBand}
                  </span>
                )}
                {internship.guardVerdict === "warning" && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/25 text-[10px] font-mono text-amber-300">
                    <ShieldAlert className="w-3 h-3" /> Sanitized Posting
                  </span>
                )}
              </div>

              <p className="text-sm font-mono text-zinc-300">
                <span className="text-indigo-300 font-semibold">{internship.company}</span> •{" "}
                {internship.location} ({internship.region}) •{" "}
                <span className="uppercase">{internship.workMode}</span>
              </p>

              <div className="flex flex-wrap items-center gap-4 mt-3 text-xs font-mono text-zinc-400">
                <span>
                  {isJob ? "Salary" : "Stipend"}: {internship.stipendText}
                </span>
                <span>Duration: {internship.duration}</span>
                <span>Deadline: {internship.deadline || "Not listed"}</span>
                {internship.contactEmail && (
                  <span className="text-sky-300 inline-flex items-center gap-1">
                    <Mail className="w-3.5 h-3.5" /> {internship.contactEmail}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleEvaluate()}
              disabled={evaluating}
              className="btn-secondary px-4 py-2.5 text-xs"
            >
              <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
              {evaluating ? "Evaluating..." : match ? "Re-Score Fit" : "Evaluate Fit"}
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={Boolean(applicationStatus) || saving}
              className="btn-secondary px-4 py-2.5 text-xs"
            >
              {applicationStatus ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" /> {applicationStatus}
                </>
              ) : (
                <>
                  <BookmarkPlus className="w-3.5 h-3.5" /> Save
                </>
              )}
            </button>
            <Link
              to={`/assistant?internshipId=${internship.id}`}
              className="btn-primary px-4 py-2.5 text-xs"
            >
              <Wand2 className="w-3.5 h-3.5" /> Tailor Resume &amp; Cover Letter
            </Link>
            <a
              href={internship.applyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary px-4 py-2.5 text-xs"
            >
              Apply External <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {/* Main Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: 4-Pillar Match & Gates */}
          <div className="lg:col-span-5 space-y-5">
            {match ? (
              <div className="glass-card p-6 border border-white/[0.08] space-y-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-display font-semibold text-white">
                    4-Pillar Fit Breakdown
                  </h2>
                  <span className="text-[10px] font-mono text-zinc-500">{match.aiProvider}</span>
                </div>

                <div className="space-y-3">
                  {[
                    { label: "Technical Alignment (35%)", score: match.technicalScore },
                    { label: "Eligibility & Auth (25%)", score: match.eligibilityScore },
                    { label: "Domain Focus (25%)", score: match.domainScore },
                    { label: "Logistics & Comp (15%)", score: match.logisticsScore },
                  ].map((p) => (
                    <div key={p.label}>
                      <div className="flex justify-between text-[11px] font-mono text-zinc-300 mb-1">
                        <span>{p.label}</span>
                        <span>{Math.round(p.score)}/100</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-indigo-500 to-sky-400"
                          style={{ width: `${Math.min(100, Math.max(0, p.score))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="pt-3 border-t border-white/[0.06] space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-400 font-mono">Eligibility Gate</span>
                    <GateBadge label="Eligibility" verdict={match.eligibilityGate} />
                  </div>
                  <p className="text-[11px] text-zinc-400">{match.eligibilityReason}</p>
                  <div className="flex items-center justify-between pt-2">
                    <span className="text-zinc-400 font-mono">Language Gate</span>
                    <GateBadge label="Language" verdict={match.languageGate} />
                  </div>
                  <p className="text-[11px] text-zinc-400">{match.languageReason}</p>
                </div>

                <div className="pt-3 border-t border-white/[0.06] space-y-3">
                  <div>
                    <div className="text-[11px] font-mono text-emerald-300 mb-1.5">Matching Skills</div>
                    <div className="flex flex-wrap gap-1.5">
                      {match.matchingSkills.map((s) => (
                        <span
                          key={s}
                          className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/25 text-[10px] font-mono text-emerald-200"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-mono text-amber-300 mb-1.5">Missing Skills</div>
                    <div className="flex flex-wrap gap-1.5">
                      {match.missingSkills.map((s) => (
                        <span
                          key={s}
                          className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/25 text-[10px] font-mono text-amber-200"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                  <p className="text-xs text-zinc-300 leading-relaxed">{match.explanation}</p>
                </div>
              </div>
            ) : (
              <div className="glass-card p-6 border border-white/[0.08] text-xs font-mono text-zinc-400">
                Not scored against your profile yet. Click &ldquo;Evaluate Fit&rdquo; above to run the 4-pillar rubric.
              </div>
            )}

            <div className="glass-card p-6 border border-white/[0.08] space-y-3">
              <h2 className="text-sm font-display font-semibold text-white">Eligibility &amp; Requirements</h2>
              <p className="text-xs text-zinc-400 leading-relaxed">
                <span className="text-zinc-200 font-semibold">Work Rights:</span>{" "}
                {internship.eligibilityNotes || "No explicit citizenship blockers detected."}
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
