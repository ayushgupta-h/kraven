import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileText,
  Mail,
  Sparkles,
  Wand2,
} from "lucide-react";
import { AmbientBackdrop } from "../components/chrome/AmbientBackdrop";
import { usePlatformMode } from "../components/chrome/PlatformModeProvider";
import { EmptyState, LoadingSkeleton, SectionHeader } from "../components/ui/SharedUi";
import { apiFetch } from "../lib/api";

interface InternshipOption {
  id: string;
  title: string;
  company: string;
  location: string;
  match?: { overallScore: number } | null;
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

interface AgentTrace {
  agentVersion: string;
  draft1Faithfulness: number;
  finalFaithfulness: number;
  draft1AtsScore: number;
  finalAtsScore: number;
  citationCoverage: number;
  citationsUsed: string[];
  unsupportedClaimsFound: string[];
  unsupportedClaimsRemaining: string[];
  revisionsRun: number;
  criticNotes: string[];
  retrievedChunks: Array<{
    sourceId: string;
    chunkType: string;
    title: string;
    similarity: number;
    snippet: string;
  }>;
  steps: Array<{
    step: string;
    status: string;
    latencyMs: number;
    summary: string;
  }>;
}

interface GeneratedDoc {
  id: string;
  internshipId: string;
  docType: "cv" | "cover_letter" | "critique";
  title: string;
  contentMd: string;
  atsScore: number | null;
  atsReport: AtsReport | null;
  agentTrace?: AgentTrace | null;
  aiProvider: string;
  createdAt: string;
}

type StudioTab = "ats" | "cv" | "cover_letter" | "critique";

export default function AssistantPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { mode, isJobsMode, plural } = usePlatformMode();
  const preselectedId = searchParams.get("internshipId") || "";

  const [internships, setInternships] = useState<InternshipOption[]>([]);
  const [selectedId, setSelectedId] = useState(preselectedId);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<StudioTab>("ats");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState("");

  const [atsReport, setAtsReport] = useState<AtsReport | null>(null);
  const [customResumeInput, setCustomResumeInput] = useState("");
  const [cvDoc, setCvDoc] = useState<GeneratedDoc | null>(null);
  const [coverDoc, setCoverDoc] = useState<GeneratedDoc | null>(null);
  const [critiqueDoc, setCritiqueDoc] = useState<GeneratedDoc | null>(null);

  useEffect(() => {
    setLoading(true);
    setSelectedId(preselectedId);
    setAtsReport(null);
    setCvDoc(null);
    setCoverDoc(null);
    setCritiqueDoc(null);
    apiFetch(`/api/internships?sort=score&type=${mode}`)
      .then(async (res) => {
        if (res.status === 401) {
          navigate("/auth");
          return;
        }
        const d = await res.json();
        const list: InternshipOption[] = d.internships || [];
        setInternships(list);
        if (!preselectedId && list.length > 0) {
          setSelectedId(list[0].id);
        }
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [mode, preselectedId, navigate]);

  useEffect(() => {
    if (!selectedId) return;
    apiFetch(`/api/assistant/documents?internshipId=${encodeURIComponent(selectedId)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((d) => {
        if (!d?.documents) return;
        const docs: GeneratedDoc[] = d.documents;
        const latestCv = docs.find((x) => x.docType === "cv") || null;
        const latestCover = docs.find((x) => x.docType === "cover_letter") || null;
        const latestCritique = docs.find((x) => x.docType === "critique") || null;
        setCvDoc(latestCv);
        setCoverDoc(latestCover);
        setCritiqueDoc(latestCritique);
        if (latestCv?.atsReport) setAtsReport(latestCv.atsReport);
      })
      .catch(() => undefined);
  }, [selectedId]);

  const runAction = async (kind: StudioTab) => {
    if (!selectedId) return;
    setBusyAction(kind);
    setError("");
    setTab(kind);
    try {
      let endpoint = "/api/assistant/ats";
      let payload: Record<string, unknown> = { internshipId: selectedId };

      if (kind === "ats") {
        endpoint = "/api/assistant/ats";
        payload = {
          internshipId: selectedId,
          resumeText: customResumeInput.trim() || undefined,
        };
      } else if (kind === "cv") {
        endpoint = "/api/assistant/resume";
      } else if (kind === "cover_letter") {
        endpoint = "/api/assistant/cover-letter";
      } else if (kind === "critique") {
        endpoint = "/api/assistant/critique";
        payload = {
          internshipId: selectedId,
          resumeMd: cvDoc?.contentMd || customResumeInput.trim() || "",
          coverLetterMd: coverDoc?.contentMd || "",
        };
      }

      const res = await apiFetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        navigate("/auth");
        return;
      }
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || d.detail || "Generation failed.");
        return;
      }

      if (kind === "ats") {
        setAtsReport(d.report);
      } else if (kind === "cv") {
        setCvDoc(d.document);
        if (d.document?.atsReport) setAtsReport(d.document.atsReport);
      } else if (kind === "cover_letter") {
        setCoverDoc(d.document);
      } else if (kind === "critique") {
        setCritiqueDoc(d.document);
      }
    } catch {
      setError("Network error running assistant request.");
    } finally {
      setBusyAction(null);
    }
  };

  const downloadMarkdown = (filename: string, content: string) => {
    const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const selectedRole = internships.find((i) => i.id === selectedId);

  return (
    <div className="relative min-h-screen bg-black pt-28 pb-20 overflow-hidden">
      <AmbientBackdrop />
      <div className="max-w-7xl mx-auto px-4 sm:px-8 relative z-10">
        <SectionHeader
          eyebrow="ATS Checker • Resume Tailor • Cover Letter • Critique"
          title="Application Studio"
          subtitle="Ground every document in your verified Profile Studio facts—check keyword coverage, build ATS-friendly Markdown drafts, and run strict pre-apply critiques."
          accent={isJobsMode ? "gold" : "emerald"}
        />

        {loading ? (
          <LoadingSkeleton rows={4} />
        ) : internships.length === 0 ? (
          <EmptyState
            icon={<Sparkles className="w-5 h-5" />}
            title={`No ${plural.toLowerCase()} loaded yet`}
            description={`Discover live ${plural.toLowerCase()} first so you can target your ATS check, tailored resume, and cover letter against a real posting.`}
            actionLabel="Go to Discover"
            actionHref="/discover"
          />
        ) : (
          <div className="space-y-6">
            {/* Role Picker & Actions */}
            <div className="glass-card p-6 border border-white/[0.08]">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
                <div className="lg:col-span-5">
                  <label className="text-[11px] font-mono text-zinc-400 block mb-1.5">
                    Target {isJobsMode ? "Job" : "Internship"} Role
                  </label>
                  <select
                    value={selectedId}
                    onChange={(e) => setSelectedId(e.target.value)}
                    className="glass-input w-full text-xs bg-[#121216]"
                  >
                    {internships.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.company} — {item.title}
                        {item.match ? ` (${item.match.overallScore}/100)` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="lg:col-span-7 flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={!selectedId || Boolean(busyAction)}
                    onClick={() => void runAction("ats")}
                    className="btn-secondary px-4 py-2.5 text-xs"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5 text-sky-400" />
                    {busyAction === "ats" ? "Scanning ATS..." : "Run ATS Scan"}
                  </button>
                  <button
                    type="button"
                    disabled={!selectedId || Boolean(busyAction)}
                    onClick={() => void runAction("cv")}
                    className="btn-primary px-4 py-2.5 text-xs"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    {busyAction === "cv" ? "Tailoring Resume..." : "Tailor Resume"}
                  </button>
                  <button
                    type="button"
                    disabled={!selectedId || Boolean(busyAction)}
                    onClick={() => void runAction("cover_letter")}
                    className="btn-secondary px-4 py-2.5 text-xs"
                  >
                    <Mail className="w-3.5 h-3.5 text-indigo-400" />
                    {busyAction === "cover_letter" ? "Drafting..." : "Draft Cover Letter"}
                  </button>
                  <button
                    type="button"
                    disabled={!selectedId || Boolean(busyAction)}
                    onClick={() => void runAction("critique")}
                    className="btn-secondary px-4 py-2.5 text-xs"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                    {busyAction === "critique" ? "Reviewing..." : "Hiring Manager Critique"}
                  </button>
                </div>
              </div>

              {error && (
                <div className="mt-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs font-mono text-rose-300">
                  {error}
                </div>
              )}
            </div>

            {/* Studio Tabs */}
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: "ats", label: "ATS Compatibility Report" },
                  { id: "cv", label: "Tailored Resume" },
                  { id: "cover_letter", label: "Cover Letter" },
                  { id: "critique", label: "Pre-Apply Critique" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-mono border transition-colors ${
                    tab === t.id
                      ? "bg-white text-zinc-950 font-semibold border-white"
                      : "bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-white"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* ATS Tab */}
            {tab === "ats" && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-5 glass-card p-6 border border-white/[0.08] space-y-4">
                  <h2 className="text-sm font-display font-semibold text-white">
                    Optional Custom Resume Text for Scan
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Leave blank to scan your saved Profile Studio resume &amp; projects, or paste an edited draft below.
                  </p>
                  <textarea
                    rows={10}
                    value={customResumeInput}
                    onChange={(e) => setCustomResumeInput(e.target.value)}
                    placeholder="Paste custom resume text to test ATS keyword match..."
                    className="glass-input w-full text-xs font-mono resize-none"
                  />
                  <button
                    type="button"
                    disabled={!selectedId || Boolean(busyAction)}
                    onClick={() => void runAction("ats")}
                    className="btn-primary w-full py-2.5 text-xs"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    {busyAction === "ats" ? "Analyzing..." : "Analyze ATS Compatibility"}
                  </button>
                </div>

                <div className="lg:col-span-7 glass-card p-6 border border-white/[0.08]">
                  {!atsReport ? (
                    <div className="py-12 text-center text-xs font-mono text-zinc-500">
                      Click &ldquo;Run ATS Scan&rdquo; to compute keyword coverage, section readiness, and buzzword checks for{" "}
                      {selectedRole ? `${selectedRole.company} — ${selectedRole.title}` : "this role"}.
                    </div>
                  ) : (
                    <div className="space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/[0.06]">
                        <div>
                          <div className="text-[11px] font-mono text-zinc-400 uppercase">ATS Score</div>
                          <div className="text-3xl font-display font-bold text-white">
                            {atsReport.atsScore}
                            <span className="text-sm text-zinc-400 font-mono"> / 100</span>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[11px] font-mono text-zinc-400 uppercase">Keyword Coverage</div>
                          <div className="text-xl font-mono font-bold text-sky-300">
                            {atsReport.keywordCoveragePct}%
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <div className="text-[11px] font-mono text-emerald-300 mb-2">Matched Keywords</div>
                          <div className="flex flex-wrap gap-1.5">
                            {atsReport.matchedKeywords.map((kw) => (
                              <span
                                key={kw}
                                className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/25 text-[10px] font-mono text-emerald-200"
                              >
                                {kw}
                              </span>
                            ))}
                            {atsReport.matchedKeywords.length === 0 && (
                              <span className="text-xs font-mono text-zinc-500">None detected</span>
                            )}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] font-mono text-amber-300 mb-2">Missing Keywords</div>
                          <div className="flex flex-wrap gap-1.5">
                            {atsReport.missingKeywords.map((kw) => (
                              <span
                                key={kw}
                                className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/25 text-[10px] font-mono text-amber-200"
                              >
                                {kw}
                              </span>
                            ))}
                            {atsReport.missingKeywords.length === 0 && (
                              <span className="text-xs font-mono text-emerald-300">All keywords covered!</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="text-[11px] font-mono text-zinc-400 uppercase">Section Readiness</div>
                        {atsReport.sectionChecks.map((sec) => (
                          <div
                            key={sec.label}
                            className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06] text-xs"
                          >
                            <span className="flex items-center gap-2 text-zinc-200">
                              <CheckCircle2
                                className={`w-3.5 h-3.5 ${sec.ok ? "text-emerald-400" : "text-amber-400"}`}
                              />
                              {sec.label}
                            </span>
                            <span className="text-[11px] font-mono text-zinc-400">{sec.note}</span>
                          </div>
                        ))}
                      </div>

                      {atsReport.suggestions.length > 0 && (
                        <div>
                          <div className="text-[11px] font-mono text-indigo-300 uppercase mb-2">
                            Actionable Edits ({atsReport.aiProvider})
                          </div>
                          <ul className="space-y-1.5 text-xs text-zinc-300 list-disc pl-4">
                            {atsReport.suggestions.map((s, idx) => (
                              <li key={idx}>{s}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Document Tabs: cv / cover_letter / critique */}
            {tab !== "ats" && (
              <div className="glass-card p-6 border border-white/[0.08]">
                {(() => {
                  const doc = tab === "cv" ? cvDoc : tab === "cover_letter" ? coverDoc : critiqueDoc;
                  if (!doc) {
                    return (
                      <div className="py-14 text-center space-y-3">
                        <FileText className="w-7 h-7 text-zinc-500 mx-auto" />
                        <p className="text-xs font-mono text-zinc-400">
                          No {tab.replace("_", " ")} generated yet for{" "}
                          {selectedRole ? `${selectedRole.company} — ${selectedRole.title}` : "this role"}.
                        </p>
                        <button
                          type="button"
                          disabled={Boolean(busyAction)}
                          onClick={() => void runAction(tab)}
                          className="btn-primary px-5 py-2.5 text-xs"
                        >
                          Generate Now
                        </button>
                      </div>
                    );
                  }
                  return (
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-white/[0.06]">
                        <div>
                          <h2 className="text-base font-display font-semibold text-white">{doc.title}</h2>
                          <p className="text-[11px] font-mono text-zinc-400">
                            Engine: {doc.aiProvider}
                            {doc.atsScore !== null ? ` • ATS Score: ${doc.atsScore}/100` : ""}
                            {doc.agentTrace
                              ? ` • Groundedness: ${Math.round(doc.agentTrace.finalFaithfulness * 100)}%`
                              : ""}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            downloadMarkdown(`${tab}-${selectedRole?.company || "draft"}.md`, doc.contentMd)
                          }
                          className="btn-secondary px-3.5 py-2 text-xs"
                        >
                          <Download className="w-3.5 h-3.5" /> Download .md
                        </button>
                      </div>
                      {doc.agentTrace && (
                        <details className="mb-5 rounded-xl bg-white/[0.03] border border-white/[0.08] p-4">
                          <summary className="cursor-pointer flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-zinc-200 select-none">
                            <span className="flex items-center gap-2">
                              <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                              Grounded RAG Evidence &amp; Self-Critique Trace
                            </span>
                            <span className="flex flex-wrap items-center gap-2 text-[10px]">
                              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/25 text-emerald-300">
                                Faithfulness {Math.round(doc.agentTrace.finalFaithfulness * 100)}%
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/25 text-sky-300">
                                ATS {doc.agentTrace.draft1AtsScore} → {doc.agentTrace.finalAtsScore}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-white/[0.06] text-zinc-300">
                                Revisions: {doc.agentTrace.revisionsRun} • Stripped:{" "}
                                {doc.agentTrace.unsupportedClaimsFound.length -
                                  doc.agentTrace.unsupportedClaimsRemaining.length}
                              </span>
                            </span>
                          </summary>
                          <div className="mt-4 space-y-4 pt-3 border-t border-white/[0.06]">
                            {doc.agentTrace.retrievedChunks.length > 0 && (
                              <div>
                                <div className="text-[10px] font-mono uppercase text-zinc-400 mb-2">
                                  Retrieved Profile Chunks (pgvector RAG)
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                  {doc.agentTrace.retrievedChunks.map((ch) => (
                                    <div
                                      key={ch.sourceId}
                                      className="p-2.5 rounded-lg bg-black/40 border border-white/[0.06] text-[11px]"
                                    >
                                      <div className="flex items-center justify-between gap-2 font-mono mb-1">
                                        <span className="text-indigo-300 font-semibold">
                                          [{ch.sourceId}] {ch.title}
                                        </span>
                                        <span className="text-zinc-500">
                                          sim {Math.round(ch.similarity * 100)}%
                                        </span>
                                      </div>
                                      <p className="text-zinc-400 line-clamp-2">{ch.snippet}</p>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                            <div>
                              <div className="text-[10px] font-mono uppercase text-zinc-400 mb-2">
                                Agent State Execution Timeline
                              </div>
                              <div className="space-y-1.5">
                                {doc.agentTrace.steps.map((st, idx) => (
                                  <div
                                    key={`${st.step}-${idx}`}
                                    className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/[0.05]"
                                  >
                                    <span className="text-zinc-200">
                                      <span className="text-emerald-400">{st.step}</span> — {st.summary}
                                    </span>
                                    <span className="text-zinc-500">{st.latencyMs}ms</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        </details>
                      )}
                      <pre
                        data-lenis-prevent
                        className="whitespace-pre-wrap text-xs sm:text-sm font-sans text-zinc-200 leading-relaxed max-h-[650px] overflow-y-auto pr-2"
                      >
                        {doc.contentMd}
                      </pre>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
