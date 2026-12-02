"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Printer,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { AmbientBackdrop } from "@/components/chrome/AmbientBackdrop";
import { usePlatformMode } from "@/components/chrome/PlatformModeProvider";
import { EmptyState, LoadingSkeleton, SectionHeader } from "@/components/ui/SharedUi";

interface InternshipOption {
  id: string;
  title: string;
  company: string;
}

interface AtsReport {
  atsScore: number;
  keywordCoveragePct: number;
  matchedKeywords: string[];
  missingKeywords: string[];
  sectionChecks: Array<{ label: string; ok: boolean; note: string }>;
  echoTraps: string[];
  suggestions: string[];
  aiProvider: string;
}

interface GeneratedDoc {
  id: string;
  internshipId: string;
  docType: string;
  title: string;
  contentMd: string;
  atsScore: number | null;
  aiProvider: string;
  createdAt: string;
}

function AssistantWorkbench() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialId = searchParams.get("internshipId") || "";
  const { mode, singular } = usePlatformMode();

  const [internships, setInternships] = useState<InternshipOption[]>([]);
  const [selectedId, setSelectedId] = useState(initialId);
  const [tab, setTab] = useState<"ats" | "cv" | "cover_letter" | "critique">("ats");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [atsReport, setAtsReport] = useState<AtsReport | null>(null);
  const [cvText, setCvText] = useState("");
  const [coverText, setCoverText] = useState("");
  const [critiqueText, setCritiqueText] = useState("");
  const [providerNote, setProviderNote] = useState("");
  const [docs, setDocs] = useState<GeneratedDoc[]>([]);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/internships?sort=score&type=${mode}`)
      .then((res) => {
        if (res.status === 401) {
          router.push("/auth");
          return null;
        }
        return res.json();
      })
      .then((d) => {
        if (d?.internships) {
          const list = d.internships as InternshipOption[];
          setInternships(list);
          if (initialId && list.some((x) => x.id === initialId)) {
            setSelectedId(initialId);
          } else {
            setSelectedId(list.length > 0 ? list[0].id : "");
          }
        }
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [initialId, router, mode]);

  useEffect(() => {
    if (!selectedId) return;
    fetch(`/api/assistant/documents?internshipId=${selectedId}`)
      .then((r) => (r.ok ? r.json() : { documents: [] }))
      .then((d) => {
        const list = (d.documents || []) as GeneratedDoc[];
        setDocs(list);
        const latestCv = list.find((x) => x.docType === "cv");
        const latestCover = list.find((x) => x.docType === "cover_letter");
        const latestCrit = list.find((x) => x.docType === "critique");
        if (latestCv) setCvText(latestCv.contentMd);
        if (latestCover) setCoverText(latestCover.contentMd);
        if (latestCrit) setCritiqueText(latestCrit.contentMd);
      });
  }, [selectedId]);

  const runAction = async (kind: "ats" | "cv" | "cover_letter" | "critique") => {
    if (!selectedId) return;
    setBusy(true);
    setProviderNote("");
    try {
      if (kind === "ats") {
        const res = await fetch("/api/assistant/ats", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ internshipId: selectedId, resumeText: cvText || undefined }),
        });
        const d = await res.json();
        if (d.report) {
          setAtsReport(d.report);
          setProviderNote(`Analyzed via ${d.report.aiProvider}`);
        }
      } else if (kind === "cv") {
        const res = await fetch("/api/assistant/resume", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ internshipId: selectedId }),
        });
        const d = await res.json();
        if (d.document) {
          setCvText(d.document.contentMd);
          setProviderNote(`Tailored CV generated via ${d.document.aiProvider}`);
        }
      } else if (kind === "cover_letter") {
        const res = await fetch("/api/assistant/cover-letter", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ internshipId: selectedId }),
        });
        const d = await res.json();
        if (d.document) {
          setCoverText(d.document.contentMd);
          setProviderNote(`Cover letter generated via ${d.document.aiProvider}`);
        }
      } else {
        const res = await fetch("/api/assistant/critique", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            internshipId: selectedId,
            resumeText: cvText || undefined,
            coverLetterText: coverText || undefined,
          }),
        });
        const d = await res.json();
        if (d.document) {
          setCritiqueText(d.document.contentMd);
          setProviderNote(`Critique generated via ${d.document.aiProvider}`);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const downloadMarkdown = (filename: string, content: string) => {
    const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <LoadingSkeleton rows={3} />;

  if (internships.length === 0) {
    return (
      <EmptyState
        icon={<FileText className="w-5 h-5" />}
        title={`Discover a ${singular} First`}
        description={`Run live discovery so you can select a target ${singular.toLowerCase()} for ATS analysis, resume tailoring, and cover letter drafting.`}
        actionLabel="Open Discovery Hub"
        actionHref="/discover"
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="glass-card p-5 border border-white/[0.08] flex flex-col lg:flex-row lg:items-end justify-between gap-4 no-print">
        <div className="flex-1">
          <label className="text-[11px] font-mono text-zinc-400 block mb-1.5">
            Target {singular}
          </label>
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="glass-input w-full text-xs bg-[#121216]"
          >
            {internships.map((i) => (
              <option key={i.id} value={i.id}>
                {i.company} — {i.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-white/[0.04] border border-white/[0.07]">
          {(
            [
              { id: "ats", label: "ATS Analyzer" },
              { id: "cv", label: "Tailored CV" },
              { id: "cover_letter", label: "Cover Letter" },
              { id: "critique", label: "Hiring Critique" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`relative z-10 px-3.5 py-2 rounded-lg text-xs font-display font-medium transition-colors ${
                tab === t.id ? "text-white" : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {tab === t.id && (
                <motion.span
                  layoutId="assistant-tab-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-lg bg-indigo-500/25 border border-indigo-400/40 -z-10"
                />
              )}
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {providerNote && (
        <div className="text-xs font-mono text-indigo-300 px-1 no-print">{providerNote}</div>
      )}

      {tab === "ats" && (
        <div className="glass-card p-6 sm:p-7 border border-white/[0.09]">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <div>
              <h2 className="text-lg font-display font-semibold text-white">
                ATS Compatibility &amp; Pre-Apply Audit
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                Checks keyword coverage, quantified impact, developer links, and echo-trap clichés.
              </p>
            </div>
            <button
              onClick={() => void runAction("ats")}
              disabled={busy}
              className="btn-primary px-5 py-2.5"
            >
              {busy ? "Analyzing..." : "Run ATS Analysis"}
            </button>
          </div>

          {atsReport && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
              <div className="md:col-span-4 p-6 rounded-2xl bg-white/[0.03] border border-white/[0.08] text-center flex flex-col justify-center">
                <span className="text-5xl font-display font-bold text-indigo-300 tabular-nums">
                  {atsReport.atsScore}%
                </span>
                <span className="text-xs font-mono text-zinc-400 uppercase mt-2">
                  ATS Readiness Score
                </span>
                <span className="text-[11px] font-mono text-sky-300 mt-1">
                  Keyword Coverage: {atsReport.keywordCoveragePct}%
                </span>
              </div>

              <div className="md:col-span-8 flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {atsReport.sectionChecks.map((c) => (
                    <div
                      key={c.label}
                      className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] flex items-start gap-2.5 text-xs"
                    >
                      {c.ok ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <p className="font-semibold text-white">{c.label}</p>
                        <p className="text-[11px] text-zinc-400">{c.note}</p>
                      </div>
                    </div>
                  ))}
                </div>

                <div>
                  <span className="text-[11px] font-mono text-amber-300 block mb-1.5">
                    Missing Role Keywords
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {atsReport.missingKeywords.map((k) => (
                      <span
                        key={k}
                        className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/25 text-[11px] font-mono text-amber-200"
                      >
                        {k}
                      </span>
                    ))}
                  </div>
                </div>

                {atsReport.echoTraps.length > 0 && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-300 font-mono">
                    Echo-trap clichés detected: {atsReport.echoTraps.join(", ")}
                  </div>
                )}

                <div>
                  <span className="text-[11px] font-mono text-indigo-300 block mb-1.5">
                    Actionable Improvements
                  </span>
                  <ul className="list-disc pl-4 text-xs text-zinc-300 space-y-1">
                    {atsReport.suggestions.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "cv" && (
        <div className="glass-card p-6 sm:p-7 border border-white/[0.09]">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4 no-print">
            <h2 className="text-lg font-display font-semibold text-white">
              Grounded Tailored Resume (Markdown + Print PDF)
            </h2>
            <div className="flex gap-2">
              <button
                onClick={() => void runAction("cv")}
                disabled={busy}
                className="btn-primary px-5 py-2"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {busy ? "Drafting..." : "Generate Tailored CV"}
              </button>
              {cvText && (
                <>
                  <button
                    onClick={() => downloadMarkdown("tailored_resume.md", cvText)}
                    className="btn-secondary px-3.5 py-2 font-mono"
                  >
                    <Download className="w-3.5 h-3.5" /> .md
                  </button>
                  <button
                    onClick={() => window.print()}
                    className="btn-secondary px-3.5 py-2 font-mono"
                  >
                    <Printer className="w-3.5 h-3.5" /> Print / PDF
                  </button>
                </>
              )}
            </div>
          </div>
          <textarea
            rows={18}
            value={cvText}
            onChange={(e) => setCvText(e.target.value)}
            placeholder="Click 'Generate Tailored CV' to create a 1-page ATS-aligned resume strictly grounded in your Profile Studio facts."
            className="glass-input w-full text-xs font-mono leading-relaxed"
          />
        </div>
      )}

      {tab === "cover_letter" && (
        <div className="glass-card p-6 sm:p-7 border border-white/[0.09]">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="text-lg font-display font-semibold text-white">
              Personalized Cover Letter
            </h2>
            <div className="flex gap-2">
              <button
                onClick={() => void runAction("cover_letter")}
                disabled={busy}
                className="btn-primary px-5 py-2"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {busy ? "Drafting..." : "Generate Cover Letter"}
              </button>
              {coverText && (
                <button
                  onClick={() => downloadMarkdown("cover_letter.md", coverText)}
                  className="btn-secondary px-3.5 py-2 font-mono"
                >
                  <Download className="w-3.5 h-3.5" /> .md
                </button>
              )}
            </div>
          </div>
          <textarea
            rows={15}
            value={coverText}
            onChange={(e) => setCoverText(e.target.value)}
            placeholder={`Click 'Generate Cover Letter' to draft a concise letter tying your real projects to this ${singular.toLowerCase()}.`}
            className="glass-input w-full text-xs font-sans leading-relaxed"
          />
        </div>
      )}

      {tab === "critique" && (
        <div className="glass-card p-6 sm:p-7 border border-white/[0.09]">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-lg font-display font-semibold text-white flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-indigo-400" /> Hiring-Manager Critique
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                Audits grounding, clarity, and missing requirements before you submit.
              </p>
            </div>
            <button
              onClick={() => void runAction("critique")}
              disabled={busy}
              className="btn-primary px-5 py-2"
            >
              {busy ? "Reviewing..." : "Run Critique"}
            </button>
          </div>
          <div className="p-5 rounded-xl bg-[#09090B] border border-white/[0.08] text-xs text-zinc-200 whitespace-pre-wrap leading-relaxed min-h-[240px]">
            {critiqueText || "Run critique to inspect actionable revision suggestions."}
          </div>
        </div>
      )}

      {docs.length > 0 && (
        <div className="glass-card p-5 border border-white/[0.07] no-print">
          <h3 className="text-xs font-display font-semibold uppercase tracking-wider text-zinc-400 mb-3">
            Saved Draft History ({docs.length})
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {docs.slice(0, 6).map((d) => (
              <div
                key={d.id}
                className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] text-xs"
              >
                <p className="font-semibold text-white truncate">{d.title}</p>
                <p className="text-[10px] font-mono text-zinc-400 mt-1">
                  {d.docType.toUpperCase()} • {d.aiProvider}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AssistantPage() {
  return (
    <div className="relative min-h-screen bg-[#09090B] pt-28 pb-20 overflow-hidden">
      <AmbientBackdrop />
      <div className="max-w-6xl mx-auto px-4 sm:px-8 relative z-10">
        <SectionHeader
          eyebrow="Application Workbench"
          title="AI Application Assistant"
          subtitle="Generate grounded tailored resumes, cover letters, ATS compatibility scores, and hiring-manager critiques before applying."
        />
        <Suspense fallback={<LoadingSkeleton rows={3} />}>
          <AssistantWorkbench />
        </Suspense>
      </div>
    </div>
  );
}
