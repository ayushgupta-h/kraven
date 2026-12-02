"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  CheckCircle2,
  FileUp,
  Github,
  Globe,
  GraduationCap,
  Linkedin,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import { AmbientBackdrop } from "@/components/chrome/AmbientBackdrop";
import { LoadingSkeleton, SectionHeader } from "@/components/ui/SharedUi";
import {
  INTERNSHIP_DOMAINS,
  TARGET_REGIONS,
  WORK_MODES,
  type CandidateProfile,
} from "@/lib/profile/types";

export default function ProfilePage() {
  const router = useRouter();
  const [profile, setProfile] = useState<CandidateProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [banner, setBanner] = useState("");
  const [newSkill, setNewSkill] = useState("");
  const [authCountry, setAuthCountry] = useState("");
  const [authStatus, setAuthStatus] = useState("");

  useEffect(() => {
    fetch("/api/profile")
      .then((res) => {
        if (res.status === 401) {
          router.push("/auth");
          return null;
        }
        return res.json();
      })
      .then((d) => {
        if (d?.profile) setProfile(d.profile);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [router]);

  const handleUpload = async (file: File) => {
    setUploading(true);
    setBanner("");
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/profile/parse-resume", {
      method: "POST",
      body: fd,
    });
    const data = await res.json();
    if (res.ok && data.profile) {
      setProfile(data.profile);
      setBanner(
        `Resume parsed (${data.extractedCharacters} chars) via ${data.aiProvider}. Review & save any updates below.`
      );
    } else {
      setBanner(data.error || "Resume parsing failed.");
    }
    setUploading(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setBanner("");
    const res = await fetch("/api/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(profile),
    });
    const data = await res.json();
    if (res.ok && data.profile) {
      setProfile(data.profile);
      setBanner("Profile saved to database.");
    } else {
      setBanner(data.error || "Save failed.");
    }
    setSaving(false);
  };

  if (loading || !profile) {
    return (
      <div className="min-h-screen bg-[#09090B] pt-28 px-4 sm:px-8 max-w-6xl mx-auto">
        <LoadingSkeleton rows={4} />
      </div>
    );
  }

  const toggleArr = (key: "targetDomains" | "targetRegions" | "preferredWorkModes", val: string) => {
    const cur = profile[key];
    setProfile({
      ...profile,
      [key]: cur.includes(val) ? cur.filter((x) => x !== val) : [...cur, val],
    });
  };

  return (
    <div className="relative min-h-screen bg-[#09090B] pt-28 pb-20 overflow-hidden">
      <AmbientBackdrop />
      <div className="max-w-6xl mx-auto px-4 sm:px-8 relative z-10">
        <SectionHeader
          eyebrow="Intelligent Candidate Profile"
          title="Profile Studio"
          subtitle="Upload your PDF/DOCX resume for instant AI extraction, set your academic timeline & work authorization, and configure target career tracks."
        />

        {/* Resume Upload Card */}
        <div className="glass-card-emerald p-6 sm:p-7 border border-white/[0.1] mb-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <span className="text-[11px] font-mono text-indigo-300 block mb-1">
                CV / Resume Ingestion (PDF, DOCX, TXT, MD • Max 5MB)
              </span>
              <h2 className="text-lg font-display font-semibold text-white">
                {profile.resumeFilename
                  ? `Active Resume: ${profile.resumeFilename}`
                  : "Upload Resume for AI Extraction"}
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                Extracts education, skills, projects, experience, GitHub/LinkedIn links, and recommends roles.
              </p>
            </div>
            <label className="cursor-pointer btn-primary px-5 py-3 shrink-0">
              <FileUp className="w-4 h-4" />
              <span>{uploading ? "Extracting..." : "Upload & Parse CV"}</span>
              <input
                type="file"
                accept=".pdf,.docx,.txt,.md"
                className="hidden"
                disabled={uploading}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleUpload(f);
                }}
              />
            </label>
          </div>
          {banner && (
            <div className="mt-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs font-mono text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{banner}</span>
            </div>
          )}
        </div>

        <form onSubmit={handleSave} className="flex flex-col gap-7">
          {/* Academic & Identity */}
          <div className="glass-card p-6 sm:p-7 border border-white/[0.08]">
            <h3 className="text-sm font-display font-semibold text-white mb-5 flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-indigo-400" /> Academic Timeline &amp; Links
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="text-[11px] font-mono text-zinc-400 block mb-1.5">
                  Academic Year
                </label>
                <input
                  value={profile.academicYear}
                  onChange={(e) => setProfile({ ...profile, academicYear: e.target.value })}
                  placeholder="e.g. 3rd Year B.Tech / MS Year 1"
                  className="glass-input w-full text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-mono text-zinc-400 block mb-1.5">
                  Expected Graduation Date
                </label>
                <input
                  value={profile.graduationDate}
                  onChange={(e) => setProfile({ ...profile, graduationDate: e.target.value })}
                  placeholder="e.g. May 2027"
                  className="glass-input w-full text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-mono text-zinc-400 block mb-1.5">
                  Degree &amp; Major
                </label>
                <input
                  value={`${profile.degree}${profile.major ? ` - ${profile.major}` : ""}`}
                  onChange={(e) => {
                    const [deg, ...rest] = e.target.value.split(" - ");
                    setProfile({
                      ...profile,
                      degree: deg,
                      major: rest.join(" - "),
                    });
                  }}
                  placeholder="B.Tech - Computer Science"
                  className="glass-input w-full text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-mono text-zinc-400 block mb-1.5">
                  Institution
                </label>
                <input
                  value={profile.institution}
                  onChange={(e) => setProfile({ ...profile, institution: e.target.value })}
                  placeholder="University / Institute"
                  className="glass-input w-full text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-mono text-zinc-400 block mb-1.5">
                  GPA / CGPA
                </label>
                <input
                  value={profile.gpa}
                  onChange={(e) => setProfile({ ...profile, gpa: e.target.value })}
                  placeholder="e.g. 8.9/10"
                  className="glass-input w-full text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-mono text-zinc-400 block mb-1.5">
                  Current Location
                </label>
                <input
                  value={profile.location}
                  onChange={(e) => setProfile({ ...profile, location: e.target.value })}
                  placeholder="e.g. Bengaluru, India"
                  className="glass-input w-full text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-mono text-zinc-400 mb-1.5 flex items-center gap-1">
                  <Github className="w-3 h-3" /> GitHub URL
                </label>
                <input
                  value={profile.githubUrl}
                  onChange={(e) => setProfile({ ...profile, githubUrl: e.target.value })}
                  placeholder="https://github.com/username"
                  className="glass-input w-full text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-mono text-zinc-400 mb-1.5 flex items-center gap-1">
                  <Linkedin className="w-3 h-3" /> LinkedIn URL
                </label>
                <input
                  value={profile.linkedinUrl}
                  onChange={(e) => setProfile({ ...profile, linkedinUrl: e.target.value })}
                  placeholder="https://linkedin.com/in/username"
                  className="glass-input w-full text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-mono text-zinc-400 mb-1.5 flex items-center gap-1">
                  <Globe className="w-3 h-3" /> Portfolio URL
                </label>
                <input
                  value={profile.portfolioUrl}
                  onChange={(e) => setProfile({ ...profile, portfolioUrl: e.target.value })}
                  placeholder="https://portfolio.dev"
                  className="glass-input w-full text-xs"
                />
              </div>
            </div>
          </div>

          {/* Skills & Recommended Roles */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-7">
            <div className="glass-card p-6 border border-white/[0.08]">
              <h3 className="text-sm font-display font-semibold text-white mb-4">
                Technical Skills ({profile.skills.length})
              </h3>
              <div className="flex gap-2 mb-4">
                <input
                  value={newSkill}
                  onChange={(e) => setNewSkill(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (newSkill.trim() && !profile.skills.includes(newSkill.trim())) {
                        setProfile({
                          ...profile,
                          skills: [...profile.skills, newSkill.trim()],
                        });
                        setNewSkill("");
                      }
                    }
                  }}
                  placeholder="Add skill (e.g. LangGraph, Docker)"
                  className="glass-input flex-1 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (newSkill.trim() && !profile.skills.includes(newSkill.trim())) {
                      setProfile({
                        ...profile,
                        skills: [...profile.skills, newSkill.trim()],
                      });
                      setNewSkill("");
                    }
                  }}
                  className="btn-secondary px-3.5"
                >
                  <Plus className="w-4 h-4 text-indigo-300" />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {profile.skills.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() =>
                      setProfile({
                        ...profile,
                        skills: profile.skills.filter((x) => x !== s),
                      })
                    }
                    className="px-2.5 py-1 rounded-lg bg-indigo-500/15 border border-indigo-400/25 text-[11px] font-mono text-indigo-200 hover:border-rose-400/50 hover:text-rose-300 transition-colors"
                    title="Click to remove"
                  >
                    {s} ×
                  </button>
                ))}
              </div>

              {profile.recommendedRoles.length > 0 && (
                <div className="mt-6 pt-4 border-t border-white/[0.06]">
                  <span className="text-[11px] font-mono text-sky-300 flex items-center gap-1.5 mb-2">
                    <Sparkles className="w-3.5 h-3.5" /> AI-Identified Suitable Roles
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {profile.recommendedRoles.map((r) => (
                      <span
                        key={r}
                        className="px-2.5 py-1 rounded-lg bg-sky-500/10 border border-sky-400/25 text-[11px] font-mono text-sky-200"
                      >
                        {r}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Work Authorization & Targets */}
            <div className="glass-card p-6 border border-white/[0.08]">
              <h3 className="text-sm font-display font-semibold text-white mb-4">
                Work Authorization &amp; Search Targets
              </h3>
              <div className="flex gap-2 mb-3">
                <input
                  value={authCountry}
                  onChange={(e) => setAuthCountry(e.target.value)}
                  placeholder="Country (e.g. India, USA)"
                  className="glass-input w-1/3 text-xs"
                />
                <input
                  value={authStatus}
                  onChange={(e) => setAuthStatus(e.target.value)}
                  placeholder="Status (e.g. Citizen / F-1 CPT / Needs sponsorship)"
                  className="glass-input flex-1 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (authCountry.trim() && authStatus.trim()) {
                      setProfile({
                        ...profile,
                        workAuthorization: {
                          ...profile.workAuthorization,
                          [authCountry.trim()]: authStatus.trim(),
                        },
                      });
                      setAuthCountry("");
                      setAuthStatus("");
                    }
                  }}
                  className="btn-secondary px-3"
                >
                  <Plus className="w-4 h-4 text-sky-300" />
                </button>
              </div>
              <div className="flex flex-col gap-1.5 mb-5">
                {Object.entries(profile.workAuthorization).map(([c, st]) => (
                  <div
                    key={c}
                    className="flex items-center justify-between px-3 py-2 rounded-lg bg-white/[0.03] border border-white/[0.06] text-xs font-mono"
                  >
                    <span>
                      <strong className="text-white">{c}:</strong>{" "}
                      <span className="text-zinc-300">{st}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const copy = { ...profile.workAuthorization };
                        delete copy[c];
                        setProfile({ ...profile, workAuthorization: copy });
                      }}
                      className="text-zinc-500 hover:text-rose-400 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <label className="text-[11px] font-mono text-zinc-400 block mb-2">
                Target Domains
              </label>
              <div className="flex flex-wrap gap-1.5 mb-4">
                {INTERNSHIP_DOMAINS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => toggleArr("targetDomains", d)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-mono border transition-colors ${
                      profile.targetDomains.includes(d)
                        ? "bg-indigo-500/20 border-indigo-400/50 text-white"
                        : "bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-white"
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>

              <label className="text-[11px] font-mono text-zinc-400 block mb-2">
                Regions &amp; Work Modes
              </label>
              <div className="flex flex-wrap gap-1.5">
                {TARGET_REGIONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => toggleArr("targetRegions", r)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-mono border transition-colors ${
                      profile.targetRegions.includes(r)
                        ? "bg-sky-500/20 border-sky-400/50 text-sky-200"
                        : "bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-white"
                    }`}
                  >
                    {r}
                  </button>
                ))}
                {WORK_MODES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => toggleArr("preferredWorkModes", m)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-mono uppercase border transition-colors ${
                      profile.preferredWorkModes.includes(m)
                        ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                        : "bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-white"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Projects Editor */}
          <div className="glass-card p-6 sm:p-7 border border-white/[0.08]">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-display font-semibold text-white">
                Projects ({profile.projects.length})
              </h3>
              <button
                type="button"
                onClick={() =>
                  setProfile({
                    ...profile,
                    projects: [
                      ...profile.projects,
                      { name: "", description: "", techStack: [] },
                    ],
                  })
                }
                className="btn-secondary py-1.5 px-3 text-xs font-mono"
              >
                <Plus className="w-3.5 h-3.5 text-indigo-400" /> Add Project
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {profile.projects.map((proj, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.07] flex flex-col gap-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      value={proj.name}
                      onChange={(e) => {
                        const next = [...profile.projects];
                        next[idx] = { ...proj, name: e.target.value };
                        setProfile({ ...profile, projects: next });
                      }}
                      placeholder="Project Title"
                      className="glass-input flex-1 py-2 text-xs font-semibold"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setProfile({
                          ...profile,
                          projects: profile.projects.filter((_, i) => i !== idx),
                        })
                      }
                      className="p-2 text-zinc-500 hover:text-rose-400 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={proj.description}
                    onChange={(e) => {
                      const next = [...profile.projects];
                      next[idx] = { ...proj, description: e.target.value };
                      setProfile({ ...profile, projects: next });
                    }}
                    placeholder="What you built & quantified impact"
                    className="glass-input py-2 text-xs resize-none"
                  />
                  <input
                    value={proj.techStack.join(", ")}
                    onChange={(e) => {
                      const next = [...profile.projects];
                      next[idx] = {
                        ...proj,
                        techStack: e.target.value
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean),
                      };
                      setProfile({ ...profile, projects: next });
                    }}
                    placeholder="Tech stack (comma-separated)"
                    className="glass-input py-1.5 text-[11px] font-mono"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end">
            <button type="submit" disabled={saving} className="btn-primary px-7 py-3 text-xs">
              <Save className="w-4 h-4" />
              <span>{saving ? "Saving..." : "Save Profile"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
