import { NextResponse } from "next/server";
import { requireUserContext, UnauthorizedError } from "@/lib/auth/session";
import { getOrCreateProfile } from "@/lib/profile/profile-service";
import { listApplications } from "@/lib/tracker/tracker-service";
import { listBackgroundJobs } from "@/lib/jobs/worker";
import { getEffectiveCredentials } from "@/lib/ai/orchestrator";
import type { OpportunityType } from "@/lib/discovery/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { user, db, accessToken } = await requireUserContext();
    const { searchParams } = new URL(req.url);
    const typeParam = searchParams.get("type");
    const opportunityType: OpportunityType | undefined =
      typeParam === "job" || typeParam === "internship" ? typeParam : undefined;

    let internQuery = db
      .from("kraven_internships")
      .select("id, title, company, region, work_mode, stipend_text, deadline, source_name, status, opportunity_type")
      .eq("user_id", user.id);
    if (opportunityType) {
      internQuery = internQuery.eq("opportunity_type", opportunityType);
    }

    const [
      profile,
      creds,
      { data: internshipRows },
      { data: matchRows },
      applications,
      jobs,
      { data: aiLogsRows },
    ] = await Promise.all([
      getOrCreateProfile(user.id, accessToken),
      getEffectiveCredentials(user.id, undefined, accessToken),
      internQuery,
      db
        .from("kraven_match_evaluations")
        .select("internship_id, overall_score, fit_band, eligibility_gate, matching_skills_json")
        .eq("user_id", user.id),
      listApplications(user.id, opportunityType, accessToken),
      listBackgroundJobs(user.id, 6, accessToken),
      db
        .from("kraven_ai_call_logs")
        .select("provider, model, status, latency_ms, fallback_from, task_type, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(8),
    ]);

    const internships = (internshipRows || []) as Record<string, unknown>[];
    const matchByInternship = new Map(
      ((matchRows || []) as Record<string, unknown>[]).map((m) => [String(m.internship_id), m])
    );

    let total = 0;
    let active = 0;
    let expired = 0;
    let scored = 0;
    let strongFits = 0;
    const candidateTopMatches: Array<{
      id: string;
      title: string;
      company: string;
      region: string;
      workMode: string;
      stipendText: string;
      deadline: string | null;
      sourceName: string;
      overallScore: number;
      fitBand: string;
      eligibilityGate: string;
      matchingSkills: string[];
    }> = [];

    for (const r of internships) {
      total += 1;
      const status = String(r.status);
      if (status === "active") active += 1;
      else if (status === "expired") expired += 1;

      const m = matchByInternship.get(String(r.id));
      if (m) {
        scored += 1;
        const overallScore = Number(m.overall_score);
        const eligGate = String(m.eligibility_gate);
        if (overallScore >= 70 && eligGate !== "FAIL") {
          strongFits += 1;
        }
        if (status === "active" && eligGate !== "FAIL") {
          candidateTopMatches.push({
            id: String(r.id),
            title: String(r.title),
            company: String(r.company),
            region: String(r.region),
            workMode: String(r.work_mode),
            stipendText: String(r.stipend_text || "Not specified"),
            deadline: r.deadline ? String(r.deadline) : null,
            sourceName: String(r.source_name),
            overallScore,
            fitBand: String(m.fit_band),
            eligibilityGate: eligGate,
            matchingSkills: JSON.parse(String(m.matching_skills_json || "[]")) as string[],
          });
        }
      }
    }

    const topMatches = candidateTopMatches
      .sort((a, b) => b.overallScore - a.overallScore)
      .slice(0, 6);

    const today = new Date().toISOString().slice(0, 10);
    const upcomingDeadlines = applications
      .filter((a) => a.deadline && a.deadline >= today && a.status !== "rejected" && a.status !== "selected")
      .sort((a, b) => (a.deadline || "").localeCompare(b.deadline || ""))
      .slice(0, 5);

    const upcomingInterviews = applications
      .filter((a) => a.nextInterviewAt && a.nextInterviewAt >= today)
      .sort((a, b) => (a.nextInterviewAt || "").localeCompare(b.nextInterviewAt || ""))
      .slice(0, 5);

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
        totalDiscovered: total,
        activeInternships: active,
        expiredInternships: expired,
        scoredInternships: scored,
        strongFits,
        trackedApplications: applications.length,
        followUpsDue: applications.filter((a) => a.needsFollowUp).length,
      },
      topMatches,
      upcomingDeadlines,
      upcomingInterviews,
      jobs,
      providerOrder: creds.order,
      aiLogs: aiLogsRows || [],
    });
  } catch (err) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: err.message }, { status: 401 });
    return NextResponse.json({ error: "Failed to load dashboard" }, { status: 500 });
  }
}
