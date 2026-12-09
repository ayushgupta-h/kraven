import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Activity, CheckCircle2, Cpu, KeyRound, Save, XCircle } from "lucide-react";
import { AmbientBackdrop } from "@/components/chrome/AmbientBackdrop";
import { LoadingSkeleton, SectionHeader } from "@/components/ui/SharedUi";
import { apiFetch } from "@/lib/api";

export default function SettingsPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState("");

  const [providerOrder, setProviderOrder] = useState("groq,openrouter,gemini");
  const [models, setModels] = useState({ groq: "", openrouter: "", gemini: "" });
  const [configured, setConfigured] = useState({
    groq: false,
    openrouter: false,
    gemini: false,
    firecrawl: false,
    reranker: false,
  });

  const [rerankerProvider, setRerankerProvider] = useState("auto");
  const [rerankerKey, setRerankerKey] = useState("");
  const [groqKey, setGroqKey] = useState("");
  const [openrouterKey, setOpenrouterKey] = useState("");
  const [geminiKey, setGeminiKey] = useState("");
  const [firecrawlKey, setFirecrawlKey] = useState("");

  const [testResults, setTestResults] = useState<
    Array<{ provider: string; ok: boolean; model?: string; latencyMs: number; error?: string }>
  >([]);
  const [logs, setLogs] = useState<Array<Record<string, unknown>>>([]);

  const load = async () => {
    const res = await apiFetch("/api/settings");
    if (res.status === 401) {
      navigate("/auth");
      return;
    }
    const d = await res.json();
    if (d.settings) {
      setProviderOrder(d.settings.order.join(","));
      setModels(d.settings.models);
      setConfigured(d.settings.configured);
      setRerankerProvider(d.settings.rerankerProvider || "auto");
    }
    setLogs(d.logs || []);
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage("");
    const body: Record<string, string> = {
      providerOrder,
      groqModel: models.groq,
      openrouterModel: models.openrouter,
      geminiModel: models.gemini,
      rerankerProvider,
    };
    if (groqKey.trim()) body.groqKey = groqKey.trim();
    if (openrouterKey.trim()) body.openrouterKey = openrouterKey.trim();
    if (geminiKey.trim()) body.geminiKey = geminiKey.trim();
    if (firecrawlKey.trim()) body.firecrawlKey = firecrawlKey.trim();
    if (rerankerKey.trim()) body.rerankerKey = rerankerKey.trim();

    const res = await apiFetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      setGroqKey("");
      setOpenrouterKey("");
      setGeminiKey("");
      setFirecrawlKey("");
      setRerankerKey("");
      setMessage("Settings encrypted and saved.");
      await load();
    }
    setSaving(false);
  };

  const handleTest = async () => {
    setTesting(true);
    const res = await apiFetch("/api/settings/test-providers", { method: "POST" });
    const d = await res.json();
    setTestResults(d.providers || []);
    setTesting(false);
    void load();
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-black pt-28 px-4 sm:px-8 max-w-5xl mx-auto">
        <LoadingSkeleton rows={3} />
      </div>
    );
  }

  return (
    <div className="relative min-h-screen bg-black pt-28 pb-20 overflow-hidden">
      <AmbientBackdrop />
      <div className="max-w-5xl mx-auto px-4 sm:px-8 relative z-10">
        <SectionHeader
          eyebrow="API Keys & Multi-LLM Failover"
          title="Orchestrator Settings"
          subtitle="Configure fallback priority order across Groq, OpenRouter, and Gemini plus Firecrawl scraping. Custom keys are encrypted with AES-256-GCM."
        />

        <div className="glass-card p-6 sm:p-7 border border-white/[0.09] mb-6">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
            <h2 className="text-sm font-display font-semibold text-white flex items-center gap-2">
              <Cpu className="w-4 h-4 text-indigo-400" /> Live Provider Health Check
            </h2>
            <button
              onClick={() => void handleTest()}
              disabled={testing}
              className="btn-primary px-4 py-2"
            >
              {testing ? "Testing Providers..." : "Test All Providers"}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {(["groq", "openrouter", "gemini", "firecrawl"] as const).map((p) => {
              const probe = testResults.find((t) => t.provider === p);
              const isConfigured = configured[p];
              return (
                <div
                  key={p}
                  className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.07]"
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-display font-semibold uppercase text-white">
                      {p}
                    </span>
                    {probe ? (
                      probe.ok ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-400" />
                      )
                    ) : (
                      <span
                        className={`text-[10px] font-mono px-2 py-0.5 rounded-full ${
                          isConfigured
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-white/[0.05] text-zinc-500"
                        }`}
                      >
                        {isConfigured ? "READY" : "UNSET"}
                      </span>
                    )}
                  </div>
                  {probe && (
                    <p className="text-[11px] font-mono text-zinc-300 mt-1">
                      {probe.ok
                        ? `OK (${probe.latencyMs}ms) ${probe.model || ""}`
                        : probe.error?.slice(0, 90)}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <form
          onSubmit={handleSave}
          className="glass-card p-6 sm:p-7 border border-white/[0.09] mb-6 flex flex-col gap-5"
        >
          <h2 className="text-sm font-display font-semibold text-white flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-sky-400" /> Fallback Order &amp; Models
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-[11px] font-mono text-zinc-400 block mb-1.5">
                Fallback Priority Order (comma-separated)
              </label>
              <input
                value={providerOrder}
                onChange={(e) => setProviderOrder(e.target.value)}
                className="glass-input w-full text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-mono text-zinc-400 block mb-1.5">Groq Model</label>
              <input
                value={models.groq}
                onChange={(e) => setModels({ ...models, groq: e.target.value })}
                className="glass-input w-full text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-mono text-zinc-400 block mb-1.5">
                OpenRouter Model
              </label>
              <input
                value={models.openrouter}
                onChange={(e) => setModels({ ...models, openrouter: e.target.value })}
                className="glass-input w-full text-xs font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-mono text-zinc-400 block mb-1.5">
                Gemini Model
              </label>
              <input
                value={models.gemini}
                onChange={(e) => setModels({ ...models, gemini: e.target.value })}
                className="glass-input w-full text-xs font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-white/[0.06]">
            <input
              type="password"
              value={groqKey}
              onChange={(e) => setGroqKey(e.target.value)}
              placeholder="Override Groq API Key (leave blank to keep current)"
              className="glass-input text-xs font-mono"
            />
            <input
              type="password"
              value={openrouterKey}
              onChange={(e) => setOpenrouterKey(e.target.value)}
              placeholder="Override OpenRouter Key (leave blank to keep current)"
              className="glass-input text-xs font-mono"
            />
            <input
              type="password"
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
              placeholder="Override Gemini API Key (leave blank to keep current)"
              className="glass-input text-xs font-mono"
            />
            <input
              type="password"
              value={firecrawlKey}
              onChange={(e) => setFirecrawlKey(e.target.value)}
              placeholder="Override Firecrawl Key (leave blank to keep current)"
              className="glass-input text-xs font-mono"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-white/[0.06]">
            <div>
              <label className="text-[11px] font-mono text-zinc-400 block mb-1.5">
                Cross-Encoder Reranker ({configured.reranker ? "API Key Set" : "Free Built-in Active"})
              </label>
              <select
                value={rerankerProvider}
                onChange={(e) => setRerankerProvider(e.target.value)}
                className="glass-input w-full text-xs font-mono bg-[#121216]"
              >
                <option value="auto">Auto (Configured Key or Built-in/LLM)</option>
                <option value="jina">Jina Reranker v2 (Multilingual)</option>
                <option value="cohere">Cohere Rerank v3.5</option>
                <option value="huggingface">Hugging Face (BAAI/bge-reranker-v2-m3)</option>
                <option value="llm">LLM Listwise Reranker (Groq/Gemini)</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-mono text-zinc-400 block mb-1.5">
                Optional Reranker API Key (Jina / Cohere / HF)
              </label>
              <input
                type="password"
                value={rerankerKey}
                onChange={(e) => setRerankerKey(e.target.value)}
                placeholder="Optional Reranker Key (AES-256-GCM encrypted)"
                className="glass-input w-full text-xs font-mono"
              />
            </div>
          </div>

          {message && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs font-mono text-emerald-300">
              {message}
            </div>
          )}

          <div className="flex justify-end">
            <button type="submit" disabled={saving} className="btn-accent px-6 py-2.5">
              <Save className="w-4 h-4" />
              <span>{saving ? "Saving..." : "Save Configuration"}</span>
            </button>
          </div>
        </form>

        <div className="glass-card p-6 border border-white/[0.08]">
          <h3 className="text-xs font-display font-semibold uppercase tracking-wider text-zinc-400 mb-4 flex items-center gap-2">
            <Activity className="w-4 h-4 text-indigo-400" /> Recent AI Call &amp; Failover Logs
          </h3>
          <div
            data-lenis-prevent
            className="flex flex-col gap-2 max-h-72 overflow-y-auto text-[11px] font-mono"
          >
            {logs.map((l, idx) => (
              <div
                key={idx}
                className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] flex flex-wrap justify-between gap-2"
              >
                <span className="text-zinc-200">
                  {String(l.task_type)} •{" "}
                  <span className="text-indigo-300">{String(l.provider)}</span> ({String(l.model)})
                </span>
                <span className={l.status === "success" ? "text-emerald-400" : "text-rose-400"}>
                  {String(l.status)} • {String(l.latency_ms)}ms
                  {l.fallback_from ? ` (failover from ${String(l.fallback_from)})` : ""}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
