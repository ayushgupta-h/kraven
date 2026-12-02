import crypto from "node:crypto";
import { z } from "zod";
import { getDbClient } from "@/lib/db";
import { completeJson } from "@/lib/ai/orchestrator";
import type { OpportunityType } from "@/lib/discovery/types";
import { getOrCreateProfile } from "@/lib/profile/profile-service";

export interface SkillGapEntry {
  skill: string;
  demandCount: number;
  priority: "Critical" | "High" | "Medium";
  relatedRoles: string[];
}

export interface RoadmapPhase {
  phase: string;
  duration: string;
  focusSkills: string[];
  outcomes: string[];
  resources: string[];
}

export interface ProjectRecommendation {
  title: string;
  skillsCovered: string[];
  description: string;
  deliverable: string;
}

const RoadmapAiSchema = z.object({
  roadmap: z
    .array(
      z.object({
        phase: z.string(),
        duration: z.string(),
        focusSkills: z.array(z.string()),
        outcomes: z.array(z.string()),
        resources: z.array(z.string()),
      })
    )
    .min(2)
    .max(5),
  recommendedProjects: z
    .array(
      z.object({
        title: z.string(),
        skillsCovered: z.array(z.string()),
        description: z.string(),
        deliverable: z.string(),
      })
    )
    .min(2)
    .max(4),
});

export async function generateSkillGapRoadmap(
  userId: string,
  opportunityType: OpportunityType = "internship",
  accessToken?: string
) {
  const profile = await getOrCreateProfile(userId, accessToken);
  const db = await getDbClient(accessToken);

  const [{ data: internshipRows }, { data: matchRows }, { data: appRows }] = await Promise.all([
    db
      .from("kraven_internships")
      .select("id, title, company, required_skills_json")
      .eq("user_id", userId)
      .eq("opportunity_type", opportunityType),
    db
      .from("kraven_match_evaluations")
      .select("internship_id, overall_score, missing_skills_json, eligibility_gate, language_gate")
      .eq("user_id", userId),
    db
      .from("kraven_applications")
      .select("id, internship_id")
      .eq("user_id", userId),
  ]);

  const matchByInternship = new Map(
    ((matchRows || []) as Record<string, unknown>[]).map((m) => [String(m.internship_id), m])
  );
  const appByInternship = new Map(
    ((appRows || []) as Record<string, unknown>[]).map((a) => [String(a.internship_id), String(a.id)])
  );

  const candidateRows: Record<string, unknown>[] = [];
  for (const r of (internshipRows || []) as Record<string, unknown>[]) {
    const id = String(r.id);
    const m = matchByInternship.get(id);
    const appId = appByInternship.get(id);
    const score = m?.overall_score !== null && m?.overall_score !== undefined ? Number(m.overall_score) : null;
    if (appId || (score !== null && score >= 45)) {
      candidateRows.push({
        id,
        title: r.title,
        company: r.company,
        required_skills_json: r.required_skills_json,
        overall_score: score,
        missing_skills_json: m?.missing_skills_json ?? null,
        eligibility_gate: m?.eligibility_gate ?? null,
        language_gate: m?.language_gate ?? null,
        app_id: appId ?? null,
      });
    }
  }

  let excludedVetoedCount = 0;
  const eligibleRows: typeof candidateRows = [];

  for (const r of candidateRows) {
    if (r.eligibility_gate === "FAIL" || r.language_gate === "FAIL") {
      excludedVetoedCount += 1;
      continue;
    }
    eligibleRows.push(r);
  }

  const userSkillsLower = new Set(profile.skills.map((s) => s.toLowerCase()));
  const skillMap = new Map<string, { count: number; roles: Set<string> }>();

  for (const r of eligibleRows) {
    const missingFromMatch =
      typeof r.missing_skills_json === "string"
        ? (JSON.parse(r.missing_skills_json) as string[])
        : [];
    const reqSkills =
      typeof r.required_skills_json === "string"
        ? (JSON.parse(r.required_skills_json) as string[])
        : [];
    const gaps =
      missingFromMatch.length > 0
        ? missingFromMatch
        : reqSkills.filter((s) => !userSkillsLower.has(s.toLowerCase()));

    const roleLabel = `${r.company}: ${r.title}`;
    for (const skill of gaps) {
      const entry = skillMap.get(skill) ?? { count: 0, roles: new Set<string>() };
      entry.count += 1;
      entry.roles.add(roleLabel);
      skillMap.set(skill, entry);
    }
  }

  const missingSkills: SkillGapEntry[] = Array.from(skillMap.entries())
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 15)
    .map(([skill, data], idx) => ({
      skill,
      demandCount: data.count,
      priority: idx < 3 || data.count >= 3 ? "Critical" : idx < 7 ? "High" : "Medium",
      relatedRoles: Array.from(data.roles).slice(0, 4),
    }));

  let roadmap: RoadmapPhase[] = [];
  let recommendedProjects: ProjectRecommendation[] = [];
  let aiProvider = "deterministic";

  const topGaps = missingSkills.slice(0, 8).map((s) => `${s.skill} (${s.demandCount} roles)`);

  try {
    const res = await completeJson(
      {
        userId,
        accessToken,
        taskType: "skill_gap_roadmap",
        systemPrompt:
          "You create practical, project-based learning roadmaps for students targeting tech & AI internships.",
        userPrompt: `Student current skills: ${profile.skills.join(", ") || "Beginner"}
Target Domains: ${profile.targetDomains.join(", ")}
Top Missing Skills from ${eligibleRows.length} eligible target internships: ${topGaps.join(", ") || "Core software & system design skills"}

Return JSON:
{
  "roadmap": [{ "phase": "Phase 1: ...", "duration": "2 weeks", "focusSkills": string[], "outcomes": string[], "resources": string[] }],
  "recommendedProjects": [{ "title": string, "skillsCovered": string[], "description": string, "deliverable": string }]
}`,
        maxTokens: 1800,
        temperature: 0.3,
      },
      RoadmapAiSchema
    );
    roadmap = res.data.roadmap;
    recommendedProjects = res.data.recommendedProjects;
    aiProvider = `${res.provider} (${res.model})`;
  } catch {
    const s1 = missingSkills.slice(0, 3).map((m) => m.skill);
    const s2 = missingSkills.slice(3, 6).map((m) => m.skill);
    roadmap = [
      {
        phase: "Phase 1: Core Missing Foundations",
        duration: "Weeks 1-2",
        focusSkills: s1.length > 0 ? s1 : ["TypeScript", "SQL", "Git"],
        outcomes: [
          "Complete official documentation tutorials",
          "Build 2 small CLI/API exercises",
        ],
        resources: ["Official Documentation", "Full Stack Open / FastAPI Docs"],
      },
      {
        phase: "Phase 2: Production Integration & Portfolio",
        duration: "Weeks 3-5",
        focusSkills: s2.length > 0 ? s2 : ["Docker", "CI/CD", "Testing"],
        outcomes: [
          "Deploy a containerized project with automated tests",
          "Publish clean README & architecture diagram",
        ],
        resources: ["Docker Official Guide", "GitHub Actions Quickstart"],
      },
    ];
    recommendedProjects = [
      {
        title: "End-to-End Domain Capstone Project",
        skillsCovered: (s1.length > 0 ? s1 : ["Python", "Docker", "PostgreSQL"]).slice(0, 4),
        description:
          "Build and deploy a measurable tool addressing a real workflow problem using your highest-demand missing skills.",
        deliverable: "Public GitHub repository with live demo, benchmarks, and unit tests.",
      },
      {
        title: "Open-Source Documentation & Bugfix Contribution",
        skillsCovered: ["Git", "Testing", ...s2.slice(0, 2)],
        description:
          "Contribute 2 merged PRs to an active open-source project in your target internship domain.",
        deliverable: "2 merged pull requests linked on your resume.",
      },
    ];
  }

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  await db.from("kraven_skill_gap_snapshots").insert({
    id,
    user_id: userId,
    opportunity_type: opportunityType,
    analyzed_count: eligibleRows.length,
    excluded_vetoed_count: excludedVetoedCount,
    missing_skills_json: JSON.stringify(missingSkills),
    roadmap_json: JSON.stringify(roadmap),
    recommended_projects_json: JSON.stringify(recommendedProjects),
    ai_provider: aiProvider,
    created_at: createdAt,
  });

  return {
    id,
    opportunityType,
    analyzedCount: eligibleRows.length,
    excludedVetoedCount,
    missingSkills,
    roadmap,
    recommendedProjects,
    aiProvider,
    createdAt,
  };
}

export async function getLatestRoadmap(
  userId: string,
  opportunityType?: OpportunityType,
  accessToken?: string
) {
  const db = await getDbClient(accessToken);
  let query = db
    .from("kraven_skill_gap_snapshots")
    .select("*")
    .eq("user_id", userId);
  if (opportunityType) {
    query = query.eq("opportunity_type", opportunityType);
  }
  const { data: rows } = await query.order("created_at", { ascending: false }).limit(5);
  const list = (rows || []) as Record<string, unknown>[];
  if (list.length === 0) return null;
  const r = list[0];
  return {
    id: String(r.id),
    opportunityType: r.opportunity_type === "job" ? "job" : "internship",
    analyzedCount: Number(r.analyzed_count),
    excludedVetoedCount: Number(r.excluded_vetoed_count),
    missingSkills: JSON.parse(String(r.missing_skills_json)) as SkillGapEntry[],
    roadmap: JSON.parse(String(r.roadmap_json)) as RoadmapPhase[],
    recommendedProjects: JSON.parse(
      String(r.recommended_projects_json)
    ) as ProjectRecommendation[],
    aiProvider: String(r.ai_provider),
    createdAt: String(r.created_at),
  };
}
