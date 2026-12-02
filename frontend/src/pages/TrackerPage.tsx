import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Clock,
  Download,
  ExternalLink,
  FileSpreadsheet,
  History,
  Kanban,
  Mail,
  Send,
  Table2,
  Trash2,
} from "lucide-react";
import { AmbientBackdrop } from "../components/chrome/AmbientBackdrop";
import { usePlatformMode } from "../components/chrome/PlatformModeProvider";
import { EmptyState, LoadingSkeleton, SectionHeader } from "../components/ui/SharedUi";
import { apiFetch, downloadApiFile } from "../lib/api";

const STATUSES = [
  { id: "saved", label: "Saved", color: "border-zinc-500/30 bg-zinc-500/10 text-zinc-300" },
  { id: "applied", label: "Applied", color: "border-sky-500/30 bg-sky-500/10 text-sky-300" },
  { id: "shortlisted", label: "Shortlisted", color: "border-indigo-500/30 bg-indigo-500/10 text-indigo-300" },
  { id: "interviewed", label: "Interviewed", color: "border-amber-500/30 bg-amber-500/10 text-amber-300" },
  { id: "selected", label: "Selected", color: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300" },
  { id: "rejected", label: "Rejected", color: "border-rose-500/30 bg-rose-500/10 text-rose-300" },
] as const;

interface TrackedApplication {
  id: string;
  internshipId: string;
  title: string;
  company: string;
  region: string;
  workMode: string;
  stipendText: string;
  sourceUrl: string;
  contactEmail: string;
  overallScore: number | null;
  status: string;
  deadline: string | null;
  nextInterviewAt: string | null;
  notes: string;
  followUpCount: number;
  daysQuiet: number;
  needsFollowUp: boolean;
  isStale: boolean;
  events: Array<{
    id: string;
    eventType: string;
    title: string;
    details: string;
    createdAt: string;
  }>;
}

export default function TrackerPage() {
  const navigate = useNavigate();
  const { mode, isJobsMode } = usePlatformMode();
  const [apps, setApps] = useState<TrackedApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"kanban" | "table">("kanban");
  const [exportError, setExportError] = useState("");
  const [followUpModal, setFollowUpModal] = useState<{
    app: TrackedApplication;
    draft: string;
  } | null>(null);
  const [historyApp, setHistoryApp] = useState<TrackedApplication | null>(null);

  const loadApps = async () => {
    setLoading(true);
    const res = await apiFetch(`/api/applications?type=${mode}`);
    if (res.status === 401) {
      navigate("/auth");
      return;
    }
    const d = await res.json();
    setApps(d.applications || []);
    setLoading(false);
  };

  useEffect(() => {
    void loadApps();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const patchApp = async (id: string, body: Record<string, unknown>) => {
    await apiFetch(`/api/applications/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    void loadApps();
  };

  const removeApp = async (id: string) => {
    await apiFetch(`/api/applications/${id}`, { method: "DELETE" });
    void loadApps();
  };

  const handleDraftFollowUp = async (app: TrackedApplication) => {
    const res = await apiFetch(`/api/applications/${app.id}/followup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markSent: false }),
    });
    const d = await res.json();
    setFollowUpModal({ app, draft: d.draft || "" });
  };

  const handleMarkFollowUpSent = async () => {
    if (!followUpModal) return;
    await apiFetch(`/api/applications/${followUpModal.app.id}/followup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markSent: true }),
    });
    setFollowUpModal(null);
    void loadApps();
  };

  const handleExportFile = async (kind: "csv" | "xlsx") => {
    setExportError("");
    const endpoint =
      kind === "csv"
        ? `/api/applications/export?type=${mode}`
        : `/api/applications/export-xlsx?type=${mode}`;
    const filename =
      kind === "csv"
        ? mode === "job"
          ? "internops-jobs.csv"
          : "internops_tracker.csv"
        : mode === "job"
        ? "internops-jobs.xlsx"
        : "internops-applications.xlsx";
    const ok = await downloadApiFile(endpoint, filename);
    if (!ok) {
      setExportError(`Failed to export ${kind.toUpperCase()} tracker file.`);
    }
  };

  return (
    <div className="relative min-h-screen bg-[#09090B] pt-28 pb-20 overflow-hidden">
      <AmbientBackdrop />
      <div className="max-w-7xl mx-auto px-4 sm:px-8 relative z-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <SectionHeader
            eyebrow="Saved • Applied • Shortlisted • Interviewed • Selected • Rejected"
            title={isJobsMode ? "Job Application Tracker" : "Internship Application Tracker"}
            subtitle="Track every submission, audit quiet windows (>10 days follow-up reminders, 60-day staleness threshold), and export sanitized CSV or Excel workbooks."
            accent={isJobsMode ? "gold" : "emerald"}
          />
          <div className="flex flex-wrap items-center gap-2 shrink-0 mb-8">
            <button
              type="button"
              onClick={() => setView("kanban")}
              className={`px-3 py-2 rounded-xl text-xs font-mono border flex items-center gap-1.5 ${
                view === "kanban"
                  ? "bg-white text-zinc-950 font-semibold border-white"
                  : "border-white/10 text-zinc-300 bg-white/[0.03]"
              }`}
            >
              <Kanban className="w-3.5 h-3.5" /> Board
            </button>
            <button
              type="button"
              onClick={() => setView("table")}
              className={`px-3 py-2 rounded-xl text-xs font-mono border flex items-center gap-1.5 ${
                view === "table"
                  ? "bg-white text-zinc-950 font-semibold border-white"
                  : "border-white/10 text-zinc-300 bg-white/[0.03]"
              }`}
            >
              <Table2 className="w-3.5 h-3.5" /> Table
            </button>
            <button
              type="button"
              onClick={() => void handleExportFile("csv")}
              className="btn-secondary px-3.5 py-2 text-xs"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
            <button
              type="button"
              onClick={() => void handleExportFile("xlsx")}
              className="btn-secondary px-3.5 py-2 text-xs"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" /> Export Excel
            </button>
          </div>
        </div>

        {exportError && (
          <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs font-mono text-rose-300">
            {exportError}
          </div>
        )}

        {loading ? (
          <LoadingSkeleton rows={4} />
        ) : apps.length === 0 ? (
          <EmptyState
            icon={<Kanban className="w-5 h-5" />}
            title="Your application board is empty"
            description="Save listings from Discover to track deadlines, interviews, and follow-up cadence here."
            actionLabel="Browse Discover"
            actionHref="/discover"
          />
        ) : view === "kanban" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
            {STATUSES.map((col) => {
              const colApps = apps.filter((a) => a.status === col.id);
              return (
                <div
                  key={col.id}
                  className="glass-card p-3.5 border border-white/[0.08] flex flex-col gap-3 min-h-[320px]"
                >
                  <div className="flex items-center justify-between px-1">
                    <span className={`text-[11px] font-mono px-2 py-0.5 rounded-md border ${col.color}`}>
                      {col.label}
                    </span>
                    <span className="text-[11px] font-mono text-zinc-500">{colApps.length}</span>
                  </div>

                  <div className="space-y-2.5">
                    {colApps.map((app) => (
                      <div
                        key={app.id}
                        className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.07] space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            to={`/internships/${app.internshipId}`}
                            className="text-xs font-display font-semibold text-white hover:text-indigo-300 leading-snug"
                          >
                            {app.title}
                          </Link>
                          {app.overallScore !== null && (
                            <span className="text-[10px] font-mono text-indigo-300 shrink-0">
                              {Math.round(app.overallScore)}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-mono text-zinc-400">
                          {app.company} • {app.region}
                        </p>

                        {app.needsFollowUp && (
                          <div className="flex items-center justify-between gap-1 px-2 py-1 rounded-md bg-amber-500/15 border border-amber-500/25 text-[10px] font-mono text-amber-300">
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3" /> {app.daysQuiet}d quiet
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleDraftFollowUp(app)}
                              className="underline hover:text-white"
                            >
                              Follow up
                            </button>
                          </div>
                        )}

                        <select
                          value={app.status}
                          onChange={(e) => void patchApp(app.id, { status: e.target.value })}
                          className="glass-input w-full py-1 px-2 text-[10px] font-mono bg-[#121216]"
                        >
                          {STATUSES.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label}
                            </option>
                          ))}
                        </select>

                        <div className="flex items-center justify-between pt-1">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setHistoryApp(app)}
                              title="View timeline"
                              className="text-zinc-500 hover:text-zinc-200"
                            >
                              <History className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDraftFollowUp(app)}
                              title="Draft follow-up email"
                              className="text-zinc-500 hover:text-sky-300"
                            >
                              <Mail className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => void removeApp(app.id)}
                            title="Remove"
                            className="text-zinc-500 hover:text-rose-300"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="glass-card border border-white/[0.08] overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-[10px] font-mono text-zinc-400 uppercase">
                  <th className="p-4">Role &amp; Company</th>
                  <th className="p-4">Status</th>
                  <th className="p-4">Score</th>
                  <th className="p-4">Deadline</th>
                  <th className="p-4">Quiet</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {apps.map((app) => (
                  <tr key={app.id} className="border-b border-white/[0.05] hover:bg-white/[0.02]">
                    <td className="p-4">
                      <Link
                        to={`/internships/${app.internshipId}`}
                        className="font-display font-semibold text-white hover:text-indigo-300"
                      >
                        {app.title}
                      </Link>
                      <div className="text-[11px] font-mono text-zinc-400">
                        {app.company} • {app.region} • {app.workMode}
                      </div>
                    </td>
                    <td className="p-4">
                      <select
                        value={app.status}
                        onChange={(e) => void patchApp(app.id, { status: e.target.value })}
                        className="glass-input py-1 px-2 text-xs bg-[#121216]"
                      >
                        {STATUSES.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-4 font-mono text-indigo-300">
                      {app.overallScore !== null ? `${Math.round(app.overallScore)}/100` : "—"}
                    </td>
                    <td className="p-4 font-mono text-zinc-400">{app.deadline || "—"}</td>
                    <td className="p-4 font-mono text-zinc-400">
                      {app.daysQuiet}d {app.isStale ? "(Stale)" : app.needsFollowUp ? "(Follow up)" : ""}
                    </td>
                    <td className="p-4 text-right space-x-3">
                      <button
                        type="button"
                        onClick={() => void handleDraftFollowUp(app)}
                        className="text-sky-300 hover:underline font-mono text-[11px]"
                      >
                        Follow-Up
                      </button>
                      <a
                        href={app.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-zinc-400 hover:text-white inline-flex items-center gap-1 font-mono text-[11px]"
                      >
                        Post <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => void removeApp(app.id)}
                        className="text-rose-400 hover:text-rose-300 font-mono text-[11px]"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Follow-up Modal */}
        {followUpModal && (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="glass-card max-w-lg w-full p-6 border border-white/15 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-display font-semibold text-white">
                  Follow-Up Draft — {followUpModal.app.company}
                </h3>
                <button
                  type="button"
                  onClick={() => setFollowUpModal(null)}
                  className="text-xs font-mono text-zinc-400 hover:text-white"
                >
                  Close
                </button>
              </div>
              <textarea
                rows={9}
                value={followUpModal.draft}
                onChange={(e) => setFollowUpModal({ ...followUpModal, draft: e.target.value })}
                className="glass-input w-full text-xs font-sans resize-none"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => navigator.clipboard.writeText(followUpModal.draft)}
                  className="btn-secondary px-4 py-2 text-xs"
                >
                  Copy Draft
                </button>
                <button
                  type="button"
                  onClick={() => void handleMarkFollowUpSent()}
                  className="btn-primary px-4 py-2 text-xs"
                >
                  <Send className="w-3.5 h-3.5" /> Mark Follow-Up Sent
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Timeline Modal */}
        {historyApp && (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="glass-card max-w-lg w-full p-6 border border-white/15 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-display font-semibold text-white">
                  Activity Log — {historyApp.company}
                </h3>
                <button
                  type="button"
                  onClick={() => setHistoryApp(null)}
                  className="text-xs font-mono text-zinc-400 hover:text-white"
                >
                  Close
                </button>
              </div>
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {historyApp.events.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] text-xs"
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono text-indigo-300">
                      <span>{ev.title}</span>
                      <span className="text-zinc-500">{ev.createdAt.slice(0, 10)}</span>
                    </div>
                    <p className="text-zinc-400 mt-1">{ev.details}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
