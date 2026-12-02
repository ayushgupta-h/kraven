import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Award,
  CheckCircle2,
  HelpCircle,
  MessageSquare,
  Play,
  Send,
  Sparkles,
} from "lucide-react";
import { AmbientBackdrop } from "@/components/chrome/AmbientBackdrop";
import { usePlatformMode } from "@/components/chrome/PlatformModeProvider";
import { EmptyState, LoadingSkeleton, SectionHeader } from "@/components/ui/SharedUi";
import { apiFetch } from "@/lib/api";

interface InterviewQuestion {
  category: string;
  question: string;
  focusSkill: string;
  hint: string;
}

interface InterviewMessage {
  role: "interviewer" | "candidate";
  content: string;
  score?: number;
  feedback?: string;
  strengths?: string[];
  improvements?: string[];
}

interface InterviewSession {
  id: string;
  roleTitle: string;
  company: string;
  difficulty: string;
  questions: InterviewQuestion[];
  messages: InterviewMessage[];
  feedback: {
    overallRating: number;
    summary: string;
    topStrengths: string[];
    priorityImprovements: string[];
    readinessVerdict: string;
  } | null;
  overallRating: number | null;
  status: string;
  aiProvider: string;
}

export default function InterviewPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialId = searchParams.get("internshipId") || "";
  const { mode, singular, plural } = usePlatformMode();

  const [internships, setInternships] = useState<
    Array<{ id: string; title: string; company: string }>
  >([]);
  const [selectedId, setSelectedId] = useState(initialId);
  const [difficulty, setDifficulty] = useState("Technical");
  const [tab, setTab] = useState<"mock" | "questions">("mock");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [questions, setQuestions] = useState<InterviewQuestion[]>([]);
  const [session, setSession] = useState<InterviewSession | null>(null);
  const [pastSessions, setPastSessions] = useState<InterviewSession[]>([]);
  const [answer, setAnswer] = useState("");

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiFetch(`/api/internships?sort=score&type=${mode}`),
      apiFetch(`/api/interview/sessions?type=${mode}`),
    ])
      .then(async ([r1, r2]) => {
        if (r1.status === 401) {
          navigate("/auth");
          return;
        }
        const d1 = await r1.json();
        const d2 = r2.ok ? await r2.json() : { sessions: [] };
        const list = (d1.internships || []) as Array<{
          id: string;
          title: string;
          company: string;
        }>;
        setInternships(list);
        if (initialId && list.some((x) => x.id === initialId)) {
          setSelectedId(initialId);
        } else {
          setSelectedId(list.length > 0 ? list[0].id : "");
        }
        setPastSessions(d2.sessions || []);
        setSession(d2.sessions?.length > 0 ? d2.sessions[0] : null);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [initialId, navigate, mode]);

  const generateQuestions = async () => {
    if (!selectedId) return;
    setBusy(true);
    const res = await apiFetch("/api/interview/questions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ internshipId: selectedId }),
    });
    const d = await res.json();
    setQuestions(d.questions || []);
    setBusy(false);
  };

  const startSession = async () => {
    if (!selectedId) return;
    setBusy(true);
    const res = await apiFetch("/api/interview/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ internshipId: selectedId, difficulty }),
    });
    const d = await res.json();
    if (d.session) {
      setSession(d.session);
      setPastSessions((prev) => [d.session, ...prev]);
      setTab("mock");
    }
    setBusy(false);
  };

  const sendTurn = async (finish = false) => {
    if (!session || !answer.trim()) return;
    setBusy(true);
    const res = await apiFetch("/api/interview/respond", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: session.id, answer, finish }),
    });
    const d = await res.json();
    if (d.session) {
      setSession(d.session);
      setAnswer("");
    }
    setBusy(false);
  };

  return (
    <div className="relative min-h-screen bg-[#09090B] pt-28 pb-20 overflow-hidden">
      <AmbientBackdrop />
      <div className="max-w-7xl mx-auto px-4 sm:px-8 relative z-10">
        <SectionHeader
          eyebrow="Adaptive Interview Simulator"
          title="Interview Prep & Mock Studio"
          subtitle="Generate role-specific technical and STAR questions and practice multi-turn mock interviews with live rubric scoring."
        />

        {loading ? (
          <LoadingSkeleton rows={3} />
        ) : internships.length === 0 ? (
          <EmptyState
            icon={<MessageSquare className="w-5 h-5" />}
            title={`Discover a ${singular} First`}
            description={`Discover ${plural.toLowerCase()} to generate role-specific interview questions and run interactive AI mock interviews.`}
            actionLabel="Open Discovery Hub"
            actionHref="/discover"
          />
        ) : (
          <div className="flex flex-col gap-6">
            <div className="glass-card p-5 border border-white/[0.08] flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
                <div>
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
                <div>
                  <label className="text-[11px] font-mono text-zinc-400 block mb-1.5">
                    Interview Round
                  </label>
                  <select
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value)}
                    className="glass-input w-full text-xs bg-[#121216]"
                  >
                    <option value="Screening">Screening</option>
                    <option value="Technical">Technical</option>
                    <option value="Deep Dive">Deep Dive</option>
                    <option value="Behavioral">Behavioral (STAR)</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => void startSession()}
                  disabled={busy}
                  className="btn-primary px-5 py-2.5"
                >
                  <Play className="w-3.5 h-3.5" /> New Mock Interview
                </button>
                <button
                  onClick={() => {
                    setTab("questions");
                    void generateQuestions();
                  }}
                  disabled={busy}
                  className="btn-secondary px-4 py-2.5"
                >
                  <HelpCircle className="w-3.5 h-3.5 text-indigo-400" /> Question Bank
                </button>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => setTab("mock")}
                className={`px-4 py-2 rounded-xl text-xs font-display font-medium transition-colors ${
                  tab === "mock"
                    ? "bg-indigo-500/20 border border-indigo-400/40 text-white"
                    : "bg-white/[0.04] border border-white/[0.07] text-zinc-400 hover:text-white"
                }`}
              >
                Live Mock Interview
              </button>
              <button
                onClick={() => setTab("questions")}
                className={`px-4 py-2 rounded-xl text-xs font-display font-medium transition-colors ${
                  tab === "questions"
                    ? "bg-indigo-500/20 border border-indigo-400/40 text-white"
                    : "bg-white/[0.04] border border-white/[0.07] text-zinc-400 hover:text-white"
                }`}
              >
                Question Bank ({questions.length || session?.questions.length || 0})
              </button>
            </div>

            {tab === "questions" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(questions.length > 0 ? questions : session?.questions || []).map((q, idx) => (
                  <div key={idx} className="glass-card p-6 border border-white/[0.08]">
                    <div className="flex items-center justify-between text-[11px] font-mono mb-2">
                      <span className="text-sky-300">{q.category}</span>
                      <span className="text-indigo-300">{q.focusSkill}</span>
                    </div>
                    <p className="text-sm font-display font-semibold text-white mb-3">
                      {q.question}
                    </p>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      <strong className="text-zinc-200">Hint:</strong> {q.hint}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {tab === "mock" && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-8 glass-card p-6 border border-white/[0.08] flex flex-col gap-4">
                  {!session ? (
                    <p className="text-xs text-zinc-400 py-8 text-center">
                      Click &ldquo;New Mock Interview&rdquo; above to begin an adaptive interview round.
                    </p>
                  ) : (
                    <>
                      <div className="flex items-center justify-between border-b border-white/[0.06] pb-3 text-xs font-mono">
                        <span className="text-white font-semibold">
                          {session.company} — {session.roleTitle} ({session.difficulty})
                        </span>
                        <span className="text-indigo-300 uppercase">{session.status}</span>
                      </div>

                      <div
                        data-lenis-prevent
                        className="flex flex-col gap-3.5 max-h-[460px] overflow-y-auto pr-1"
                      >
                        {session.messages.map((m, i) => (
                          <div
                            key={i}
                            className={`p-4 rounded-2xl border text-xs leading-relaxed ${
                              m.role === "interviewer"
                                ? "bg-indigo-500/10 border-indigo-400/25 text-zinc-100"
                                : "bg-white/[0.04] border-white/[0.08] text-zinc-200 ml-6"
                            }`}
                          >
                            <span className="text-[10px] font-mono uppercase tracking-wider block mb-1 text-sky-300">
                              {m.role === "interviewer" ? "AI Interviewer" : "Your Answer"}
                            </span>
                            <p className="whitespace-pre-wrap">{m.content}</p>
                            {m.score !== undefined && (
                              <div className="mt-3 pt-3 border-t border-white/[0.08] flex flex-col gap-1.5 text-[11px]">
                                <span className="font-mono font-semibold text-emerald-300">
                                  Turn Score: {m.score}/10 — {m.feedback}
                                </span>
                                {m.improvements && m.improvements.length > 0 && (
                                  <span className="text-amber-300">
                                    Improve: {m.improvements.join(" • ")}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>

                      {session.feedback && (
                        <div className="p-5 rounded-2xl bg-indigo-500/10 border border-indigo-400/30">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-display font-semibold text-indigo-300 flex items-center gap-1.5">
                              <Award className="w-4 h-4" /> Final Scorecard:{" "}
                              {session.feedback.readinessVerdict}
                            </span>
                            <span className="text-lg font-display font-bold text-white tabular-nums">
                              {session.feedback.overallRating}/10
                            </span>
                          </div>
                          <p className="text-xs text-zinc-300 mb-3">{session.feedback.summary}</p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
                            <div>
                              <strong className="text-emerald-300 block mb-1">Strengths</strong>
                              {session.feedback.topStrengths.map((s, idx) => (
                                <p key={idx} className="text-zinc-300 flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" /> {s}
                                </p>
                              ))}
                            </div>
                            <div>
                              <strong className="text-amber-300 block mb-1">
                                Priority Improvements
                              </strong>
                              {session.feedback.priorityImprovements.map((s, idx) => (
                                <p key={idx} className="text-zinc-300">
                                  • {s}
                                </p>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}

                      {session.status === "active" && (
                        <div className="flex flex-col gap-3 pt-2 border-t border-white/[0.06]">
                          <textarea
                            rows={3}
                            value={answer}
                            onChange={(e) => setAnswer(e.target.value)}
                            placeholder="Type your response (use concrete metrics or STAR structure)..."
                            className="glass-input w-full text-xs resize-none"
                          />
                          <div className="flex flex-wrap justify-end gap-2">
                            <button
                              onClick={() => void sendTurn(false)}
                              disabled={busy || !answer.trim()}
                              className="btn-primary px-5 py-2.5"
                            >
                              <Send className="w-3.5 h-3.5" />{" "}
                              {busy ? "Evaluating..." : "Submit Answer"}
                            </button>
                            <button
                              onClick={() => void sendTurn(true)}
                              disabled={busy || !answer.trim()}
                              className="btn-secondary px-4 py-2.5"
                            >
                              <Sparkles className="w-3.5 h-3.5 text-amber-300" /> Submit &amp; End
                              Interview
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>

                <div className="lg:col-span-4 glass-card p-6 border border-white/[0.08] h-fit">
                  <h3 className="text-xs font-display font-semibold uppercase tracking-wider text-zinc-400 mb-4">
                    Recent Sessions ({pastSessions.length})
                  </h3>
                  <div className="flex flex-col gap-2.5">
                    {pastSessions.map((s) => (
                      <button
                        key={s.id}
                        onClick={() => setSession(s)}
                        className={`text-left p-3 rounded-xl border transition-colors ${
                          session?.id === s.id
                            ? "bg-indigo-500/15 border-indigo-400/40"
                            : "bg-white/[0.03] border-white/[0.06] hover:border-white/15"
                        }`}
                      >
                        <p className="text-xs font-semibold text-white truncate">{s.company}</p>
                        <p className="text-[11px] text-zinc-400 truncate">{s.roleTitle}</p>
                        <p className="text-[10px] font-mono text-sky-300 mt-1">
                          {s.difficulty} • {s.overallRating ? `${s.overallRating}/10` : s.status}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
