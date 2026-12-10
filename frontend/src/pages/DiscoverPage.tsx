import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  BookmarkPlus,
  Check,
  ExternalLink,
  FileSpreadsheet,
  Filter,
  Globe2,
  Mail,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { AmbientBackdrop } from "../components/chrome/AmbientBackdrop";
import { usePlatformMode } from "../components/chrome/PlatformModeProvider";
import {
  EmptyState,
  GateBadge,
  LoadingSkeleton,
  ScoreRing,
  SectionHeader,
} from "../components/ui/SharedUi";
import { apiFetch, downloadApiFile } from "../lib/api";
import {
  INTERNSHIP_DOMAINS,
  POPULAR_CITIES,
  TARGET_CITIES_BY_REGION,
  TARGET_REGIONS,
  matchesCityFilter,
} from "../lib/types";

const SOURCES = [
  { id: "greenhouse", label: "Greenhouse ATS" },
  { id: "lever", label: "Lever ATS" },
  { id: "ashby", label: "Ashby ATS" },
  { id: "remotive", label: "Remotive Remote" },
  { id: "arbeitnow", label: "Arbeitnow EU/Global" },
  { id: "himalayas", label: "Himalayas Remote" },
  { id: "jobicy", label: "Jobicy Remote" },
  { id: "remoteok", label: "RemoteOK" },
  { id: "wwr", label: "We Work Remotely RSS" },
  { id: "firecrawl", label: "Firecrawl Web" },
] as const;

interface DiscoveredItem {
  id: string;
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
  deadline: string | null;
  isAcceptingApplications: boolean;
  status: string;
  guardVerdict: string;
  contactEmail: string;
  applicationStatus: string | null;
  retrieval?: {
    ftsScore: number;
    vectorSimilarity: number;
    rrfScore: number;
    rerankScore: number;
    provider: string;
  } | null;
  match: {
    overallScore: number;
    fitBand: string;
    eligibilityGate: string;
    languageGate: string;
    matchingSkills: string[];
    missingSkills: string[];
  } | null;
}

export default function DiscoverPage() {
  const navigate = useNavigate();
  const { mode, isJobsMode, plural } = usePlatformMode();
  const [items, setItems] = useState<DiscoveredItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [launchQuery, setLaunchQuery] = useState("AI Machine Learning Software Intern");
  const [selectedDomains, setSelectedDomains] = useState<string[]>([
    "AI/ML Engineering",
    "Generative AI",
    "Software Development",
  ]);
  const [selectedRegions, setSelectedRegions] = useState<string[]>([
    "India",
    "USA",
    "Europe",
    "Remote",
  ]);
  const [selectedCities, setSelectedCities] = useState<string[]>([]);
  const [customCityInput, setCustomCityInput] = useState("");
  const [selectedSources, setSelectedSources] = useState<string[]>([
    "greenhouse",
    "lever",
    "ashby",
    "remotive",
    "arbeitnow",
    "himalayas",
    "jobicy",
    "remoteok",
    "wwr",
    "firecrawl",
  ]);
  const [customUrlsText, setCustomUrlsText] = useState("");
  const [activeJob, setActiveJob] = useState<{
    id: string;
    status: string;
    progress: number;
    stageMessage: string;
  } | null>(null);

  const [unfilteredTotal, setUnfilteredTotal] = useState(0);
  const [availableCities, setAvailableCities] = useState<string[]>([]);
  const [searchMeta, setSearchMeta] = useState<{
    mode: string;
    reranker: string;
    embeddedCount: number;
    totalCount: number;
  } | null>(null);
  const [filterError, setFilterError] = useState("");
  const [bulkSaving, setBulkSaving] = useState(false);
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const [bulkBanner, setBulkBanner] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const [q, setQ] = useState("");
  const [searchMode, setSearchMode] = useState<"keyword" | "hybrid">("hybrid");
  const [useProfileRank, setUseProfileRank] = useState(false);
  const [fDomain, setFDomain] = useState("");
  const [fRegion, setFRegion] = useState("");
  const [fCity, setFCity] = useState("");
  const [fWorkMode, setFWorkMode] = useState("");
  const [fPaid, setFPaid] = useState("");
  const [fMinStipend, setFMinStipend] = useState("");
  const [fDuration, setFDuration] = useState("");
  const [fSkill, setFSkill] = useState("");
  const [fExp, setFExp] = useState("");
  const [fDeadlineBefore, setFDeadlineBefore] = useState("");
  const [fEligibility, setFEligibility] = useState("");
  const [fAcceptingOnly, setFAcceptingOnly] = useState(true);
  const [fSort, setFSort] = useState("score");

  const fetchInternships = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setFilterError("");

    const params = new URLSearchParams();
    params.set("type", mode);
    if (q) params.set("q", q);
    params.set("searchMode", searchMode);
    params.set("rerank", "true");
    if (useProfileRank) params.set("useProfile", "true");
    if (fDomain) params.set("domain", fDomain);
    if (fRegion) params.set("region", fRegion);
    if (fCity) params.set("city", fCity);
    if (fWorkMode) params.set("workMode", fWorkMode);
    if (fPaid) params.set("paid", fPaid);
    if (fMinStipend) params.set("minStipend", fMinStipend);
    if (fDuration) params.set("duration", fDuration);
    if (fSkill) params.set("skill", fSkill);
    if (fExp) params.set("experienceLevel", fExp);
    if (fDeadlineBefore) params.set("deadlineBefore", fDeadlineBefore);
    if (fEligibility) params.set("eligibility", fEligibility);
    if (fAcceptingOnly) params.set("acceptingOnly", "true");
    params.set("sort", fSort);

    try {
      const res = await apiFetch(`/api/internships?${params.toString()}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (res.status === 401) {
        navigate("/auth");
        return;
      }
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        setFilterError(`Filter query failed (HTTP ${res.status}). ${text.slice(0, 80)}`);
        setLoading(false);
        return;
      }
      const data = await res.json();
      setItems(data.internships || []);
      setUnfilteredTotal(data.unfilteredTotal ?? (data.internships || []).length);
      setAvailableCities(data.availableCities || []);
      setSearchMeta(data.searchMeta || null);
      setLoading(false);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setFilterError("Failed to reach backend /api/internships. Check your API server.");
      setLoading(false);
    }
  }, [
    q,
    searchMode,
    useProfileRank,
    fDomain,
    fRegion,
    fCity,
    fWorkMode,
    fPaid,
    fMinStipend,
    fDuration,
    fSkill,
    fExp,
    fDeadlineBefore,
    fEligibility,
    fAcceptingOnly,
    fSort,
    mode,
    navigate,
  ]);

  const hasActiveFilters = Boolean(
    q ||
      useProfileRank ||
      fDomain ||
      fRegion ||
      fCity ||
      fWorkMode ||
      fPaid ||
      fMinStipend ||
      fDuration ||
      fSkill ||
      fExp ||
      fDeadlineBefore ||
      fEligibility ||
      !fAcceptingOnly
  );

  const resetFilters = () => {
    setQ("");
    setUseProfileRank(false);
    setFDomain("");
    setFRegion("");
    setFCity("");
    setFWorkMode("");
    setFPaid("");
    setFMinStipend("");
    setFDuration("");
    setFSkill("");
    setFExp("");
    setFDeadlineBefore("");
    setFEligibility("");
    setFAcceptingOnly(true);
    setFSort("score");
  };

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (fDomain && !item.domainTags.some((d) => d.toLowerCase() === fDomain.toLowerCase())) {
        return false;
      }
      if (fRegion && item.region.toLowerCase() !== fRegion.toLowerCase()) {
        if (!(fRegion.toLowerCase() === "remote" && item.workMode === "remote")) {
          return false;
        }
      }
      if (fCity && !matchesCityFilter(item.location, item.title, fCity)) return false;
      if (fWorkMode && item.workMode !== fWorkMode) return false;
      if (fPaid && item.isPaid !== fPaid) return false;
      if (fEligibility && (item.match?.eligibilityGate || "UNSCORED") !== fEligibility) {
        return false;
      }
      if (fAcceptingOnly && (!item.isAcceptingApplications || item.status !== "active")) {
        return false;
      }
      return true;
    });
  }, [items, fDomain, fRegion, fCity, fWorkMode, fPaid, fEligibility, fAcceptingOnly]);

  useEffect(() => {
    setItems([]);
    setLoading(true);
    setBulkBanner("");
    setFilterError("");
    setFExp("");
    setLaunchQuery((prev) => {
      if (mode === "job" && prev === "AI Machine Learning Software Intern") {
        return "Software Engineer AI ML Full-Stack Backend";
      }
      if (mode === "internship" && prev === "Software Engineer AI ML Full-Stack Backend") {
        return "AI Machine Learning Software Intern";
      }
      return prev;
    });
  }, [mode]);

  useEffect(() => {
    void fetchInternships();
  }, [fetchInternships]);

  const midRefreshJobRef = useRef<string>("");

  useEffect(() => {
    if (!activeJob || activeJob.status === "completed" || activeJob.status === "failed") {
      return;
    }
    const timer = setInterval(async () => {
      const res = await apiFetch(`/api/jobs/${activeJob.id}`);
      if (!res.ok) return;
      const d = await res.json();
      setActiveJob(d.job);
      if (d.job.progress >= 85 && midRefreshJobRef.current !== d.job.id) {
        midRefreshJobRef.current = d.job.id;
        void fetchInternships();
      }
      if (d.job.status === "completed" || d.job.status === "failed") {
        void fetchInternships();
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [activeJob, fetchInternships]);

  const startJob = async (endpoint: string, body: unknown) => {
    const res = await apiFetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.status === 401) {
      navigate("/auth");
      return;
    }
    const data = await res.json();
    if (data.job) setActiveJob(data.job);
  };

  const handleLaunchDiscovery = async (e: React.FormEvent) => {
    e.preventDefault();
    const customUrls = customUrlsText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    await startJob("/api/discover", {
      opportunityType: mode,
      query: launchQuery,
      domains: selectedDomains,
      regions: selectedRegions,
      cities: selectedCities,
      sources: selectedSources,
      customUrls,
    });
  };

  const addCustomCity = () => {
    const city = customCityInput.trim();
    if (!city) return;
    if (!selectedCities.some((c) => c.toLowerCase() === city.toLowerCase())) {
      setSelectedCities((prev) => [...prev, city]);
    }
    setCustomCityInput("");
  };

  const presetCitySet = useMemo(() => {
    const s = new Set<string>();
    TARGET_CITIES_BY_REGION.forEach((g) => g.cities.forEach((c) => s.add(c.toLowerCase())));
    return s;
  }, []);

  const extraDiscoveredCities = useMemo(
    () => availableCities.filter((c) => !presetCitySet.has(c.toLowerCase())),
    [availableCities, presetCitySet]
  );

  const launchCityOptions = useMemo(() => {
    const extra = selectedCities.filter(
      (c) => !POPULAR_CITIES.some((p) => p.toLowerCase() === c.toLowerCase())
    );
    return [...POPULAR_CITIES, ...extra];
  }, [selectedCities]);

  const handleSaveToTracker = async (internshipId: string) => {
    await apiFetch("/api/applications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ internshipId, status: "saved" }),
    });
    void fetchInternships();
  };

  const handleBulkSave = async () => {
    const ids = filteredItems.map((item) => item.id);
    if (ids.length === 0) return;
    setBulkSaving(true);
    setFilterError("");
    setBulkBanner("");
    try {
      const res = await apiFetch("/api/applications/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ internshipIds: ids, status: "saved" }),
      });
      if (res.status === 401) {
        navigate("/auth");
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setFilterError(data.error || data.detail || "Bulk save failed");
        return;
      }
      setBulkBanner(
        `Saved ${data.createdCount} new listing(s) to Tracker (${data.skippedExistingCount} already tracked).`
      );
      void fetchInternships();
    } catch {
      setFilterError("Failed to save listed internships to Tracker.");
    } finally {
      setBulkSaving(false);
    }
  };

  const handleExportExcel = async () => {
    const ids = filteredItems.map((item) => item.id);
    if (ids.length === 0) return;
    setExportingXlsx(true);
    setFilterError("");
    try {
      const ok = await downloadApiFile(
        "/api/internships/export-xlsx",
        "kraven-opportunities.xlsx",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ internshipIds: ids }),
        }
      );
      if (!ok) {
        setFilterError("Failed to generate Excel sheet.");
      }
    } catch {
      setFilterError("Failed to export Excel sheet.");
    } finally {
      setExportingXlsx(false);
    }
  };

  const handleExportTrackedExcel = async () => {
    const ok = await downloadApiFile(
      `/api/applications/export-xlsx?type=${mode}`,
      mode === "job" ? "kraven-jobs.xlsx" : "kraven-applications.xlsx"
    );
    if (!ok) {
      setFilterError("Failed to export tracked applications Excel.");
    }
  };

  const toggleItem = (arr: string[], val: string, setter: (v: string[]) => void) => {
    setter(arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val]);
  };

  return (
    <div className="relative min-h-screen bg-black pt-28 pb-20 overflow-hidden">
      <AmbientBackdrop />
      <div className="max-w-7xl mx-auto px-4 sm:px-8 relative z-10">
        <SectionHeader
          eyebrow="Multi-Source Crawler • Firecrawl + Public ATS"
          title={isJobsMode ? "Full-Time Job Discovery Hub" : "Internship Discovery Hub"}
          subtitle={
            isJobsMode
              ? "Crawl live company career pages and public ATS boards for full-time engineering & AI jobs with robots.txt checks, sanitization, and deduplication."
              : "Crawl live company career pages and public ATS boards with robots.txt checks, prompt-injection sanitization, canonical deduplication, and student-specific filters."
          }
          accent={isJobsMode ? "gold" : "emerald"}
        />

        {/* Discovery Launch Panel */}
        <form
          onSubmit={handleLaunchDiscovery}
          className="glass-card-emerald p-6 sm:p-7 border border-white/[0.09] mb-8"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 flex flex-col gap-4">
              <div>
                <label className="text-[11px] font-mono text-zinc-400 block mb-1.5">
                  Search Query / Focus
                </label>
                <input
                  type="text"
                  value={launchQuery}
                  onChange={(e) => setLaunchQuery(e.target.value)}
                  placeholder="e.g. Generative AI Intern, Backend Python Intern, GSoC"
                  className="glass-input w-full text-xs"
                />
              </div>

              <div>
                <label className="text-[11px] font-mono text-zinc-400 block mb-1.5">
                  Domains
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {INTERNSHIP_DOMAINS.map((d) => {
                    const active = selectedDomains.includes(d);
                    return (
                      <button
                        type="button"
                        key={d}
                        onClick={() => toggleItem(selectedDomains, d, setSelectedDomains)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-mono transition-colors border ${
                          active
                            ? "bg-indigo-500/20 border-indigo-400/50 text-indigo-200"
                            : "bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-white"
                        }`}
                      >
                        {d}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="text-[11px] font-mono text-zinc-400 block mb-1.5">
                  Target Regions
                </label>
                <div className="flex flex-wrap gap-2">
                  {TARGET_REGIONS.map((r) => {
                    const active = selectedRegions.includes(r);
                    return (
                      <button
                        type="button"
                        key={r}
                        onClick={() => toggleItem(selectedRegions, r, setSelectedRegions)}
                        className={`px-3 py-1 rounded-lg text-[10px] font-mono transition-colors border ${
                          active
                            ? "bg-sky-500/20 border-sky-400/50 text-sky-200"
                            : "bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-white"
                        }`}
                      >
                        {r}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="text-[11px] font-mono text-zinc-400 block mb-1.5">
                  Target Cities (optional — e.g. Bangalore, London, San Francisco)
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {launchCityOptions.map((c) => {
                    const active = selectedCities.includes(c);
                    return (
                      <button
                        type="button"
                        key={c}
                        onClick={() => toggleItem(selectedCities, c, setSelectedCities)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-mono transition-colors border ${
                          active
                            ? "bg-[#2055FF]/25 border-[#3B82F6]/60 text-blue-200"
                            : "bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-white"
                        }`}
                      >
                        {c}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customCityInput}
                    onChange={(e) => setCustomCityInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addCustomCity();
                      }
                    }}
                    placeholder="Add any city (e.g. Bangalore, Tokyo, Austin)..."
                    className="glass-input flex-1 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={addCustomCity}
                    className="btn-secondary px-3 py-1.5 text-[11px]"
                  >
                    Add City
                  </button>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 flex flex-col gap-4">
              <div>
                <label className="text-[11px] font-mono text-zinc-400 block mb-1.5">
                  Sources (Public APIs + Firecrawl)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {SOURCES.map((s) => {
                    const active = selectedSources.includes(s.id);
                    return (
                      <button
                        type="button"
                        key={s.id}
                        onClick={() => toggleItem(selectedSources, s.id, setSelectedSources)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-mono transition-colors border ${
                          active
                            ? "bg-white text-zinc-950 font-semibold border-white"
                            : "bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-white"
                        }`}
                      >
                        {s.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="text-[11px] font-mono text-zinc-400 block mb-1.5">
                  Custom Career / ATS / RSS Feed URLs (one per line, robots.txt respected)
                </label>
                <textarea
                  rows={3}
                  value={customUrlsText}
                  onChange={(e) => setCustomUrlsText(e.target.value)}
                  placeholder="https://boards.greenhouse.io/vercel&#10;https://jobs.ashbyhq.com/supabase&#10;https://weworkremotely.com/categories/remote-programming-jobs.rss"
                  className="glass-input w-full text-xs font-mono resize-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="submit"
                  disabled={activeJob?.status === "running" || activeJob?.status === "queued"}
                  className="btn-primary px-5 py-2.5"
                >
                  <Globe2 className="w-4 h-4" />
                  <span>
                    {activeJob?.status === "running" || activeJob?.status === "queued"
                      ? "Crawling..."
                      : "Launch Live Discovery"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void startJob("/api/match/batch", { limit: 20, opportunityType: mode })
                  }
                  className="btn-secondary px-4 py-2.5"
                >
                  <Sparkles className="w-3.5 h-3.5 text-indigo-400" /> Rank Unscored
                </button>
                <button
                  type="button"
                  onClick={() => void startJob("/api/internships/sweep", { checkLive: false })}
                  className="btn-secondary px-4 py-2.5"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-zinc-400" /> Sweep Expired
                </button>
                <button
                  type="button"
                  onClick={() => void startJob("/api/internships/backfill-embeddings", {})}
                  className="btn-secondary px-4 py-2.5"
                >
                  <Sparkles className="w-3.5 h-3.5 text-sky-400" />
                  Index Vectors
                  {searchMeta
                    ? ` (${searchMeta.embeddedCount}/${searchMeta.totalCount})`
                    : ""}
                </button>
              </div>
            </div>
          </div>

          {activeJob && (
            <div className="mt-5 pt-4 border-t border-white/[0.08]">
              <div className="flex items-center justify-between text-[11px] font-mono mb-2">
                <span className={activeJob.status === "failed" ? "text-rose-300" : "text-indigo-300"}>
                  {activeJob.stageMessage}
                </span>
                <span
                  className={`uppercase ${
                    activeJob.status === "failed"
                      ? "text-rose-400"
                      : activeJob.status === "completed"
                      ? "text-emerald-300"
                      : "text-sky-300"
                  }`}
                >
                  {activeJob.status} • {activeJob.progress}%
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className={`h-full transition-transform duration-300 origin-left ${
                    activeJob.status === "failed"
                      ? "bg-rose-500"
                      : activeJob.status === "completed"
                      ? "bg-emerald-400"
                      : "bg-gradient-to-r from-indigo-500 via-violet-400 to-sky-400"
                  }`}
                  style={{ transform: `scaleX(${Math.max(0.03, activeJob.progress / 100)})` }}
                />
              </div>
            </div>
          )}
        </form>

        {/* 9-Dimension Filter Bar */}
        <div className="glass-card p-5 border border-white/[0.08] mb-8">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2 text-[11px] font-mono text-zinc-300">
              <Filter className="w-3.5 h-3.5 text-indigo-400" />{" "}
              {isJobsMode ? "Job Filters" : "Internship Filters"} (Showing {filteredItems.length}{" "}
              of {unfilteredTotal || items.length} results)
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = searchMode === "hybrid" ? "keyword" : "hybrid";
                  setSearchMode(next);
                  if (next === "hybrid" && (q || useProfileRank)) setFSort("relevance");
                }}
                className={`text-[11px] font-mono px-3 py-1.5 rounded-lg border transition-colors flex items-center gap-1.5 ${
                  searchMode === "hybrid"
                    ? "bg-[#2055FF]/20 border-[#3B82F6]/60 text-blue-200"
                    : "border-white/15 bg-white/[0.03] text-zinc-400 hover:text-white"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                {searchMode === "hybrid" ? "pgvector Hybrid + Rerank: ON" : "Keyword Mode"}
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !useProfileRank;
                  setUseProfileRank(next);
                  if (next) {
                    setSearchMode("hybrid");
                    setFSort("relevance");
                  }
                }}
                className={`text-[11px] font-mono px-3 py-1.5 rounded-lg border transition-colors flex items-center gap-1.5 ${
                  useProfileRank
                    ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                    : "border-white/15 bg-white/[0.03] text-zinc-400 hover:text-white"
                }`}
              >
                Match My Profile (Vector)
              </button>
              <button
                type="button"
                disabled={filteredItems.length === 0 || bulkSaving}
                onClick={() => void handleBulkSave()}
                className="text-[11px] font-mono px-3 py-1.5 rounded-lg bg-indigo-500/15 border border-indigo-400/35 text-indigo-200 hover:bg-indigo-500/25 disabled:opacity-40 transition-colors flex items-center gap-1.5"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                {bulkSaving
                  ? "Saving All..."
                  : `Save All Listed (${filteredItems.length}) to Tracker`}
              </button>
              <button
                type="button"
                disabled={filteredItems.length === 0 || exportingXlsx}
                onClick={() => void handleExportExcel()}
                className="text-[11px] font-mono px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-40 transition-colors flex items-center gap-1.5"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                {exportingXlsx ? "Exporting..." : "Export Listed (.xlsx)"}
              </button>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-[11px] font-mono px-3 py-1.5 rounded-lg border border-white/15 text-zinc-300 hover:bg-white/[0.06] transition-colors"
                >
                  Reset Filters
                </button>
              )}
            </div>
          </div>
          {bulkBanner && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-emerald-200">
              <span>{bulkBanner}</span>
              <div className="flex items-center gap-3">
                <Link to="/tracker" className="text-white hover:underline">
                  Open Tracker →
                </Link>
                <button
                  type="button"
                  onClick={() => void handleExportTrackedExcel()}
                  className="text-emerald-300 hover:underline flex items-center gap-1"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Export Tracked Excel (.xlsx)
                </button>
              </div>
            </div>
          )}
          {filterError && (
            <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs font-mono text-rose-300">
              {filterError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search title, company..."
                className="glass-input w-full pl-8 py-2 text-xs"
              />
            </div>
            <select
              value={fDomain}
              onChange={(e) => setFDomain(e.target.value)}
              className="glass-input py-2 text-xs bg-[#121216]"
            >
              <option value="">All Domains</option>
              {INTERNSHIP_DOMAINS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <select
              value={fRegion}
              onChange={(e) => setFRegion(e.target.value)}
              className="glass-input py-2 text-xs bg-[#0B0C10]"
            >
              <option value="">All Regions</option>
              {TARGET_REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
              <option value="Global">Global</option>
            </select>
            <select
              value={fCity}
              onChange={(e) => setFCity(e.target.value)}
              aria-label="Filter by City"
              className="glass-input py-2 text-xs bg-[#0B0C10]"
            >
              <option value="">All Cities</option>
              {TARGET_CITIES_BY_REGION.map((group) => (
                <optgroup key={group.region} label={group.region}>
                  {group.cities.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </optgroup>
              ))}
              {extraDiscoveredCities.length > 0 && (
                <optgroup label="Other Discovered Cities">
                  {extraDiscoveredCities.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </optgroup>
              )}
              {fCity &&
                !presetCitySet.has(fCity.toLowerCase()) &&
                !extraDiscoveredCities.some((c) => c.toLowerCase() === fCity.toLowerCase()) && (
                  <option value={fCity}>{fCity}</option>
                )}
            </select>
            <input
              value={fCity}
              onChange={(e) => setFCity(e.target.value)}
              placeholder="Or type any city (e.g. Bangalore)..."
              aria-label="Custom City Filter"
              className="glass-input py-2 text-xs"
            />
            <select
              value={fWorkMode}
              onChange={(e) => setFWorkMode(e.target.value)}
              className="glass-input py-2 text-xs bg-[#121216]"
            >
              <option value="">Any Work Mode</option>
              <option value="remote">Remote</option>
              <option value="hybrid">Hybrid</option>
              <option value="onsite">Onsite</option>
            </select>
            <select
              value={fPaid}
              onChange={(e) => setFPaid(e.target.value)}
              className="glass-input py-2 text-xs bg-[#121216]"
            >
              <option value="">Paid &amp; Unpaid</option>
              <option value="paid">Paid Only</option>
              <option value="unpaid">Unpaid</option>
              <option value="unspecified">Unspecified</option>
            </select>
            <select
              value={fSort}
              onChange={(e) => setFSort(e.target.value)}
              className="glass-input py-2 text-xs bg-[#121216]"
            >
              <option value="score">Sort: Best Fit Score</option>
              <option value="relevance">Sort: Hybrid Rerank Score</option>
              <option value="newest">Sort: Newly Discovered</option>
              <option value="deadline">Sort: Earliest Deadline</option>
              <option value="stipend">
                {isJobsMode ? "Sort: Highest Salary" : "Sort: Highest Stipend"}
              </option>
            </select>

            <input
              value={fSkill}
              onChange={(e) => setFSkill(e.target.value)}
              placeholder="Required skill (e.g. PyTorch)"
              className="glass-input py-2 text-xs"
            />
            <input
              value={fDuration}
              onChange={(e) => setFDuration(e.target.value)}
              placeholder={isJobsMode ? "Type (e.g. Full-Time)" : "Duration (e.g. 12 weeks)"}
              className="glass-input py-2 text-xs"
            />
            <input
              type="number"
              value={fMinStipend}
              onChange={(e) => setFMinStipend(e.target.value)}
              placeholder={isJobsMode ? "Min salary amount" : "Min stipend amount"}
              className="glass-input py-2 text-xs"
            />
            <select
              value={fExp}
              onChange={(e) => setFExp(e.target.value)}
              className="glass-input py-2 text-xs bg-[#121216]"
            >
              <option value="">All Experience Levels</option>
              {isJobsMode ? (
                <>
                  <option value="Entry">Entry / Junior</option>
                  <option value="Mid-Level">Mid-Level</option>
                  <option value="Senior">Senior / Staff</option>
                  <option value="Research">Research / PhD</option>
                </>
              ) : (
                <>
                  <option value="Undergrad">Student / Undergrad</option>
                  <option value="Masters">Graduate / Masters</option>
                  <option value="PhD">Graduate / PhD</option>
                  <option value="Fresher">Fresher / New Grad</option>
                </>
              )}
            </select>
            <select
              value={fEligibility}
              onChange={(e) => setFEligibility(e.target.value)}
              className="glass-input py-2 text-xs bg-[#121216]"
            >
              <option value="">All Eligibility Gates</option>
              <option value="PASS">Eligibility: PASS</option>
              <option value="FLAG">Eligibility: FLAG</option>
              <option value="FAIL">Eligibility: FAIL</option>
            </select>
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10">
              <label className="text-[11px] font-mono text-zinc-300 flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fAcceptingOnly}
                  onChange={(e) => setFAcceptingOnly(e.target.checked)}
                  className="accent-indigo-500"
                />
                Accepting Only
              </label>
              <input
                type="date"
                title="Deadline before"
                value={fDeadlineBefore}
                onChange={(e) => setFDeadlineBefore(e.target.value)}
                className="bg-transparent text-[10px] font-mono text-zinc-400 outline-none w-24"
              />
            </div>
          </div>
        </div>

        {/* Results */}
        {loading ? (
          <LoadingSkeleton rows={5} />
        ) : filteredItems.length === 0 ? (
          <EmptyState
            icon={<Search className="w-5 h-5" />}
            title={`No ${plural} Match Current Filters`}
            description={
              hasActiveFilters
                ? `Try relaxing one or more filter criteria, or click Reset Filters to inspect all discovered ${plural.toLowerCase()}.`
                : `Click 'Launch Live Discovery' above to fetch live ${plural.toLowerCase()} from Greenhouse, Lever, Ashby, Remotive, Arbeitnow, and Firecrawl.`
            }
            actionLabel={hasActiveFilters ? "Reset Filters" : undefined}
            onAction={hasActiveFilters ? resetFilters : undefined}
          />
        ) : (
          <div className="grid grid-cols-1 gap-3.5">
            {filteredItems.map((item) => (
              <div
                key={item.id}
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  e.currentTarget.style.setProperty("--mx", `${e.clientX - rect.left}px`);
                  e.currentTarget.style.setProperty("--my", `${e.clientY - rect.top}px`);
                }}
                className="spotlight-card glass-card-emerald p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5 hover:-translate-y-0.5"
              >
                <div className="flex items-start gap-4 min-w-0">
                  <ScoreRing score={item.match?.overallScore} />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                      <Link
                        to={`/internships/${item.id}`}
                        className="text-base sm:text-lg font-display font-semibold text-white hover:text-indigo-300 transition-colors"
                      >
                        {item.title}
                      </Link>
                      {item.match && (
                        <>
                          <GateBadge label="Elig" verdict={item.match.eligibilityGate} />
                          <GateBadge label="Lang" verdict={item.match.languageGate} />
                        </>
                      )}
                      {item.guardVerdict === "warning" && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/25 text-[10px] font-mono text-amber-300">
                          <ShieldAlert className="w-3 h-3" /> Sanitized
                        </span>
                      )}
                      {item.retrieval && (
                        <span
                          title={`Vector: ${Math.round(item.retrieval.vectorSimilarity * 100)}% • RRF: ${item.retrieval.rrfScore.toFixed(4)} • Reranker: ${item.retrieval.provider}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/30 text-[10px] font-mono text-sky-200"
                        >
                          Rerank {Math.round(item.retrieval.rerankScore * 100)}%
                          {item.retrieval.vectorSimilarity > 0
                            ? ` • Vec ${Math.round(item.retrieval.vectorSimilarity * 100)}%`
                            : ""}
                        </span>
                      )}
                      {!item.isAcceptingApplications && (
                        <span className="px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/25 text-[10px] font-mono text-rose-300 uppercase">
                          {item.status}
                        </span>
                      )}
                    </div>

                    <p className="text-xs font-mono text-zinc-300">
                      <span className="text-indigo-300 font-semibold">{item.company}</span> •{" "}
                      {item.location} ({item.region}) •{" "}
                      <span className="uppercase">{item.workMode}</span> • {item.experienceLevel}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 mt-2 text-[11px] font-mono text-zinc-400">
                      <span>
                        {isJobsMode ? "Salary:" : "Stipend:"} {item.stipendText}
                      </span>
                      <span>• Duration: {item.duration}</span>
                      <span>• Deadline: {item.deadline ?? "Not listed"}</span>
                      <span>• Source: {item.sourceName}</span>
                      {item.contactEmail && (
                        <span className="inline-flex items-center gap-1 text-sky-300">
                          <Mail className="w-3 h-3" /> {item.contactEmail}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5 mt-3">
                      {item.domainTags.map((d, idx) => (
                        <span
                          key={`${d}-${idx}`}
                          className="px-2 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-400/25 text-[10px] font-mono text-indigo-200"
                        >
                          {d}
                        </span>
                      ))}
                      {item.requiredSkills.slice(0, 7).map((s, idx) => (
                        <span
                          key={`${s}-${idx}`}
                          className="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-[10px] font-mono text-zinc-300"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap lg:flex-col items-end gap-2 shrink-0">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => void handleSaveToTracker(item.id)}
                      disabled={Boolean(item.applicationStatus)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-display font-medium flex items-center gap-1.5 border transition-colors ${
                        item.applicationStatus
                          ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                          : "border-white/10 bg-white/[0.04] hover:border-indigo-400/40 text-zinc-200"
                      }`}
                    >
                      {item.applicationStatus ? (
                        <>
                          <Check className="w-3.5 h-3.5" /> {item.applicationStatus}
                        </>
                      ) : (
                        <>
                          <BookmarkPlus className="w-3.5 h-3.5" /> Save
                        </>
                      )}
                    </button>
                    <Link
                      to={`/internships/${item.id}`}
                      className="btn-primary px-4 py-2 text-xs"
                    >
                      Inspect
                    </Link>
                  </div>
                  <a
                    href={item.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-mono text-zinc-400 hover:text-indigo-300 inline-flex items-center gap-1 transition-colors"
                  >
                    Original Posting <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
