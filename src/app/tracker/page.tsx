"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Calendar,
  Clock,
  Download,
  ExternalLink,
  FileSpreadsheet,
  History,
  Mail,
  Trash2,
} from "lucide-react";
import { AmbientBackdrop } from "@/components/chrome/AmbientBackdrop";
import { usePlatformMode } from "@/components/chrome/PlatformModeProvider";
import { EmptyState, LoadingSkeleton, SectionHeader } from "@/components/ui/SharedUi";

const STATUSES = [
  "saved",
  "applied",
  "shortlisted",
  "interviewed",
  "selected",
  "rejected",
] as const;

const STAGE_DOT: Record<string, string> = {
  saved: "bg-zinc-400",
  applied: "bg-indigo-400",
  shortlisted: "bg-sky-400",
  interviewed: "bg-violet-400",
  selected: "bg-emerald-400",
  rejected: "bg-rose-400",
};

interface TrackedApp {
  id: string;
  internshipId: string;
  title: string;
  company: string;
  region: string;
  workMode: string;
  sourceUrl: string;
  applyUrl?: string;
  stipendText: string;
  overallScore: number | null;
  status: string;
  deadline: string | null;
  nextInterviewAt: string | null;
  notes: string;
  followUpCount: number;
  daysQuiet: number;
  needsFollowUp: boolean;
  isStale: boolean;
  events: Array<{ id: string; title: string; details: string; createdAt: string }>;
}

export default function TrackerPage() {
  const router = useRouter();
  const { mode, isJobsMode, plural } = usePlatformMode();
  const [apps, setApps] = useState<TrackedApp[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"kanban" | "table">("kanban");
  const [selectedHistory, setSelectedHistory] = useState<TrackedApp | null>(null);
  const [followupDraft, setFollowupDraft] = useState<{ appId: string; text: string } | null>(null);

  const load = async () => {
    setLoading(true);
    const res = await fetch(`/api/applications?type=${mode}`);
    if (res.status === 401) {
      router.push("/auth");
      return;
    }
    const d = await res.json();
    setApps(d.applications || []);
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, [mode]);

  const patchApp = async (
    id: string,
    patch: Partial<{
      status: string;
      deadline: string | null;
      nextInterviewAt: string | null;
      notes: string;
    }>
  ) => {
    await fetch(`/api/applications/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    void load();
  };

  const removeApp = async (id: string) => {
    await fetch(`/api/applications/${id}`, { method: "DELETE" });
    void load();
  };

  const handleDraftFollowUp = async (appId: string, markSent = false) => {
    const res = await fetch(`/api/applications/${appId}/followup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markSent }),
    });
    const d = await res.json();
    if (markSent) {
      setFollowupDraft(null);
      void load();
    } else if (d.draft) {
      setFollowupDraft({ appId, text: d.draft });
    }
  };

  return (
    <div className="relative min-h-screen bg-[#09090B] pt-28 pb-20 overflow-hidden">
      <AmbientBackdrop />
      <div className="max-w-7xl mx-auto px-4 sm:px-8 relative z-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <SectionHeader
            eyebrow="Pipeline Management"
            title={isJobsMode ? "Job Application Tracker" : "Application Tracker"}
            subtitle="Track Saved, Applied, Shortlisted, Interviewed, Selected & Rejected stages with deadline alerts, 10-day follow-up drafting, and formula-safe CSV/Excel export."
            accent={isJobsMode ? "gold" : "emerald"}
          />
          <div className="flex flex-wrap gap-2 mb-2 md:mb-8">
            <button
              onClick={() => setView(view === "kanban" ? "table" : "kanban")}
              className="btn-secondary px-4 py-2 text-xs font-mono"
            >
              View: {view === "kanban" ? "Kanban" : "Table"}
            </button>
            <a
              href={`/api/applications/export?type=${mode}`}
              className="btn-secondary px-4 py-2 text-xs font-mono"
            >
              <Download className="w-3.5 h-3.5 text-indigo-400" /> Export CSV
            </a>
            <a
              href={`/api/applications/export-xlsx?type=${mode}`}
              className="btn-primary px-4 py-2 text-xs font-mono"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> Export Excel (.xlsx)
            </a>
          </div>
        </div>

        {loading ? (
          <LoadingSkeleton rows={4} />
        ) : apps.length === 0 ? (
          <EmptyState
            icon={<Calendar className="w-5 h-5" />}
            title={`No Tracked ${plural} Yet`}
            description={`Save ${plural.toLowerCase()} from the Discovery Hub to track statuses, interview dates, and follow-up cadences.`}
            actionLabel={`Browse ${plural}`}
            actionHref="/discover"
          />
        ) : view === "kanban" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
            {STATUSES.map((col) => {
              const colApps = apps.filter((a) => a.status === col);
              return (
                <div
                  key={col}
                  className="glass-card p-3.5 border border-white/[0.08] flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between border-b border-white/[0.06] pb-2.5 px-1">
                    <span className="flex items-center gap-2 text-xs font-display font-semibold capitalize text-white">
                      <span className={`w-2 h-2 rounded-full ${STAGE_DOT[col] || "bg-zinc-400"}`} />
                      {col}
                    </span>
                    <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                      {colApps.length}
                    </span>
                  </div>
                  {colApps.map((a) => (
                    <motion.div
                      key={a.id}
                      layout
                      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                      className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.07] hover:border-indigo-400/35 flex flex-col gap-2 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/internships/${a.internshipId}`}
                          className="text-xs font-display font-semibold text-white hover:text-indigo-300 leading-snug transition-colors"
                        >
                          {a.title}
                        </Link>
                        {a.overallScore !== null && (
                          <span className="text-[10px] font-mono text-indigo-300 bg-indigo-500/15 px-1.5 py-0.5 rounded shrink-0 tabular-nums">
                            {Math.round(a.overallScore)}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-mono text-zinc-400">{a.company}</p>

                      {a.deadline && (
                        <span className="text-[10px] font-mono text-amber-300 flex items-center gap-1">
                          <Clock className="w-3 h-3" /> Due {a.deadline}
                        </span>
                      )}
                      {a.needsFollowUp && (
                        <span className="text-[10px] font-mono text-amber-300 flex items-center gap-1">
                          <AlertCircle className="w-3 h-3" /> {a.daysQuiet}d quiet — Follow-up due
                        </span>
                      )}
                      {a.isStale && (
                        <span className="text-[10px] font-mono text-rose-400">
                          Stale (60d+ quiet)
                        </span>
                      )}

                      <select
                        value={a.status}
                        onChange={(e) => void patchApp(a.id, { status: e.target.value })}
                        className="glass-input py-1.5 px-2 text-[11px] font-mono bg-[#121216]"
                      >
                        {STATUSES.map((s) => (
                          <option key={s} value={s}>
                            Move → {s}
                          </option>
                        ))}
                      </select>

                      <div className="flex items-center justify-between pt-1.5 border-t border-white/[0.05] text-zinc-400">
                        <div className="flex gap-2.5 items-center">
                          <button
                            onClick={() => setSelectedHistory(a)}
                            title="History"
                            className="hover:text-indigo-300 transition-colors"
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => void handleDraftFollowUp(a.id, false)}
                            title="Draft Follow-up"
                            className="hover:text-amber-300 transition-colors"
                          >
                            <Mail className="w-3.5 h-3.5" />
                          </button>
                          <a
                            href={a.applyUrl || a.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Direct Apply Link"
                            className="hover:text-white flex items-center gap-1 text-[10px] font-mono text-indigo-300 transition-colors"
                          >
                            Apply <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                        <button
                          onClick={() => void removeApp(a.id)}
                          title="Remove"
                          className="hover:text-rose-400 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </motion.div>
                  ))}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="glass-card p-5 border border-white/[0.08] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[11px] font-mono text-zinc-400 uppercase border-b border-white/[0.08]">
                <tr>
                  <th className="py-3 px-3">Role &amp; Company</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Fit</th>
                  <th className="py-3 px-3">Deadline</th>
                  <th className="py-3 px-3">Next Interview</th>
                  <th className="py-3 px-3">Quiet</th>
                  <th className="py-3 px-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {apps.map((a) => (
                  <tr
                    key={a.id}
                    className="border-b border-white/[0.05] hover:bg-white/[0.02] transition-colors"
                  >
                    <td className="py-3.5 px-3">
                      <Link
                        href={`/internships/${a.internshipId}`}
                        className="font-display font-semibold text-white hover:text-indigo-300 transition-colors"
                      >
                        {a.title}
                      </Link>
                      <p className="text-[11px] font-mono text-zinc-400 mt-0.5">{a.company}</p>
                    </td>
                    <td className="py-3.5 px-3">
                      <select
                        value={a.status}
                        onChange={(e) => void patchApp(a.id, { status: e.target.value })}
                        className="glass-input py-1.5 px-2.5 text-xs bg-[#121216]"
                      >
                        {STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3.5 px-3 font-mono text-indigo-300 tabular-nums">
                      {a.overallScore !== null ? `${Math.round(a.overallScore)}%` : "—"}
                    </td>
                    <td className="py-3.5 px-3">
                      <input
                        type="date"
                        value={a.deadline || ""}
                        onChange={(e) => void patchApp(a.id, { deadline: e.target.value || null })}
                        className="glass-input py-1 px-2 text-[11px] font-mono"
                      />
                    </td>
                    <td className="py-3.5 px-3">
                      <input
                        type="date"
                        value={a.nextInterviewAt || ""}
                        onChange={(e) =>
                          void patchApp(a.id, { nextInterviewAt: e.target.value || null })
                        }
                        className="glass-input py-1 px-2 text-[11px] font-mono"
                      />
                    </td>
                    <td className="py-3.5 px-3 font-mono text-zinc-400 tabular-nums">
                      {a.daysQuiet}d
                    </td>
                    <td className="py-3.5 px-3">
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => setSelectedHistory(a)}
                          className="text-indigo-300 hover:underline"
                        >
                          History
                        </button>
                        <button
                          onClick={() => void handleDraftFollowUp(a.id, false)}
                          className="text-amber-300 hover:underline"
                        >
                          Follow-up
                        </button>
                        <a
                          href={a.applyUrl || a.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Direct Apply Link"
                          className="text-emerald-300 hover:text-emerald-200 flex items-center gap-1"
                        >
                          Apply <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* History Modal */}
        <AnimatePresence>
          {selectedHistory && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="glass-card max-w-lg w-full p-6 border border-white/[0.12] bg-[#121216]"
              >
                <div className="flex items-center justify-between mb-4 pb-3 border-b border-white/[0.06]">
                  <h3 className="text-base font-display font-semibold text-white">
                    {selectedHistory.company} — Activity History
                  </h3>
                  <button
                    onClick={() => setSelectedHistory(null)}
                    className="text-xs font-mono text-zinc-400 hover:text-white"
                  >
                    Close ×
                  </button>
                </div>
                <div data-lenis-prevent className="flex flex-col gap-2.5 max-h-80 overflow-y-auto">
                  {selectedHistory.events.map((ev) => (
                    <div
                      key={ev.id}
                      className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] text-xs"
                    >
                      <p className="font-semibold text-indigo-300">{ev.title}</p>
                      {ev.details && <p className="text-zinc-300 mt-0.5">{ev.details}</p>}
                      <p suppressHydrationWarning className="text-[10px] font-mono text-zinc-500 mt-1">
                        {new Date(ev.createdAt).toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Follow-up Modal */}
        <AnimatePresence>
          {followupDraft && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="glass-card max-w-lg w-full p-6 border border-indigo-400/30 bg-[#121216]"
              >
                <h3 className="text-base font-display font-semibold text-white mb-3">
                  AI Follow-Up Draft
                </h3>
                <textarea
                  rows={8}
                  value={followupDraft.text}
                  onChange={(e) => setFollowupDraft({ ...followupDraft, text: e.target.value })}
                  className="glass-input w-full text-xs mb-4 leading-relaxed"
                />
                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => setFollowupDraft(null)}
                    className="btn-secondary px-4 py-2 text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => void handleDraftFollowUp(followupDraft.appId, true)}
                    className="btn-primary px-4 py-2 text-xs"
                  >
                    Mark Follow-Up Sent
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
