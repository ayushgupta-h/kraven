import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/lib/auth/session";
import { dbAll, dbGet } from "@/lib/db";
import { getOrCreateProfile } from "@/lib/profile/profile-service";
import { listApplications } from "@/lib/tracker/tracker-service";
import { listBackgroundJobs } from "@/lib/jobs/worker";
import { getEffectiveCredentials } from "@/lib/ai/orchestrator";

import type { OpportunityType } from "@/lib/discovery/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const { searchParams } = new URL(req.url);
    const typeParam = searchParams.get("type");
    const opportunityType: OpportunityType | undefined =
      typeParam === "job" || typeParam === "internship" ? typeParam : undefined;

    const profile = getOrCreateProfile(user.id);
    const creds = getEffectiveCredentials(user.id);

    const counts = opportunityType
      ? dbGet<{
          total: number;
          active: number;
          expired: number;
          scored: number;
          strong_fits: number;
        }>(
          `SELECT
            COUNT(*) AS total,
            SUM(CASE WHEN i.status = 'active' THEN 1 ELSE 0 END) AS active,
            SUM(CASE WHEN i.status = 'expired' THEN 1 ELSE 0 END) AS expired,
            COUNT(m.id) AS scored,
            SUM(CASE WHEN m.overall_score >= 70 AND m.eligibility_gate != 'FAIL' THEN 1 ELSE 0 END) AS strong_fits
           FROM internships i
           LEFT JOIN match_evaluations m ON m.internship_id = i.id AND m.user_id = i.user_id
           WHERE i.user_id = ? AND i.opportunity_type = ?`,
          user.id,
          opportunityType
        )
      : dbGet<{
          total: number;
          active: number;
          expired: number;
          scored: number;
          strong_fits: number;
        }>(
          `SELECT
            COUNT(*) AS total,
            SUM(CASE WHEN i.status = 'active' THEN 1 ELSE 0 END) AS active,
            SUM(CASE WHEN i.status = 'expired' THEN 1 ELSE 0 END) AS expired,
            COUNT(m.id) AS scored,
            SUM(CASE WHEN m.overall_score >= 70 AND m.eligibility_gate != 'FAIL' THEN 1 ELSE 0 END) AS strong_fits
           FROM internships i
           LEFT JOIN match_evaluations m ON m.internship_id = i.id AND m.user_id = i.user_id
           WHERE i.user_id = ?`,
          user.id
        );

    const topMatchRows = opportunityType
      ? dbAll<Record<string, unknown>>(
          `SELECT i.id, i.title, i.company, i.region, i.work_mode, i.stipend_text, i.deadline, i.source_name,
                  m.overall_score, m.fit_band, m.eligibility_gate, m.matching_skills_json
           FROM internships i
           JOIN match_evaluations m ON m.internship_id = i.id AND m.user_id = i.user_id
           WHERE i.user_id = ? AND i.opportunity_type = ? AND i.status = 'active' AND m.eligibility_gate != 'FAIL'
           ORDER BY m.overall_score DESC
           LIMIT 6`,
          user.id,
          opportunityType
        )
      : dbAll<Record<string, unknown>>(
          `SELECT i.id, i.title, i.company, i.region, i.work_mode, i.stipend_text, i.deadline, i.source_name,
                  m.overall_score, m.fit_band, m.eligibility_gate, m.matching_skills_json
           FROM internships i
           JOIN match_evaluations m ON m.internship_id = i.id AND m.user_id = i.user_id
           WHERE i.user_id = ? AND i.status = 'active' AND m.eligibility_gate != 'FAIL'
           ORDER BY m.overall_score DESC
           LIMIT 6`,
          user.id
        );

    const topMatches = topMatchRows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      company: String(r.company),
      region: String(r.region),
      workMode: String(r.work_mode),
      stipendText: String(r.stipend_text || "Not specified"),
      deadline: r.deadline ? String(r.deadline) : null,
      sourceName: String(r.source_name),
      overallScore: Number(r.overall_score),
      fitBand: String(r.fit_band),
      eligibilityGate: String(r.eligibility_gate),
      matchingSkills: JSON.parse(String(r.matching_skills_json || "[]")) as string[],
    }));

    const applications = listApplications(user.id, opportunityType);
    const today = new Date().toISOString().slice(0, 10);
    const upcomingDeadlines = applications
      .filter((a) => a.deadline && a.deadline >= today && a.status !== "rejected" && a.status !== "selected")
      .sort((a, b) => (a.deadline || "").localeCompare(b.deadline || ""))
      .slice(0, 5);

    const upcomingInterviews = applications
      .filter((a) => a.nextInterviewAt && a.nextInterviewAt >= today)
      .sort((a, b) => (a.nextInterviewAt || "").localeCompare(b.nextInterviewAt || ""))
      .slice(0, 5);

    const jobs = listBackgroundJobs(user.id, 6);
    const aiLogs = dbAll<Record<string, unknown>>(
      `SELECT provider, model, status, latency_ms, fallback_from, task_type, created_at
       FROM ai_call_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 8`,
      user.id
    );

    const profileCompleteness = [
      Boolean(profile.academicYear),
      Boolean(profile.graduationDate),
      profile.skills.length >= 3,
      profile.projects.length >= 1,
      Boolean(profile.githubUrl || profile.linkedinUrl),
      Object.keys(profile.workAuthorization).length >= 1,
    ].filter(Boolean).length;

    return NextResponse.json({
      user,
      profileCompletenessPct: Math.round((profileCompleteness / 6) * 100),
      counts: {
        totalDiscovered: Number(counts?.total || 0),
        activeInternships: Number(counts?.active || 0),
        expiredInternships: Number(counts?.expired || 0),
        scoredInternships: Number(counts?.scored || 0),
        strongFits: Number(counts?.strong_fits || 0),
        trackedApplications: applications.length,
        followUpsDue: applications.filter((a) => a.needsFollowUp).length,
      },
      topMatches,
      upcomingDeadlines,
      upcomingInterviews,
      jobs,
      providerOrder: creds.order,
      aiLogs,
    });
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    return NextResponse.json({ error: "Failed to load dashboard" }, { status: 500 });
  }
}
