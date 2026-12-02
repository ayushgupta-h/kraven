import crypto from "node:crypto";
import { z } from "zod";
import { getDbClient } from "@/lib/db";
import { completeJson, completeText } from "@/lib/ai/orchestrator";
import type { NormalizedInternship } from "@/lib/discovery/types";
import type { CandidateProfile } from "@/lib/profile/types";

export interface AtsReport {
  atsScore: number;
  keywordCoveragePct: number;
  matchedKeywords: string[];
  missingKeywords: string[];
  sectionChecks: Array<{ label: string; ok: boolean; note: string }>;
  echoTraps: string[];
  suggestions: string[];
  aiProvider: string;
}

const ECHO_TRAPS = [
  "hardworking",
  "team player",
  "self-starter",
  "detail-oriented",
  "think outside the box",
  "synergy",
  "passionate about technology",
  "fast learner",
];

const AtsAiSchema = z.object({
  suggestions: z.array(z.string()).min(1).max(6),
});

export async function analyzeAtsCompatibility(
  userId: string,
  profile: CandidateProfile,
  internship: NormalizedInternship,
  customResumeText?: string,
  accessToken?: string
): Promise<AtsReport> {
  const resumeBody =
    customResumeText?.trim() ||
    [
      profile.resumeRawText,
      profile.headline,
      profile.degree,
      profile.institution,
      profile.skills.join(" "),
      profile.projects.map((p) => `${p.name} ${p.description} ${p.techStack.join(" ")}`).join("\n"),
      profile.experience.map((e) => `${e.title} ${e.company} ${e.highlights.join(" ")}`).join("\n"),
    ]
      .filter(Boolean)
      .join("\n");

  const lower = resumeBody.toLowerCase();
  const targetKeywords = Array.from(
    new Set([
      ...internship.requiredSkills,
      ...(internship.domainTags.filter((d) => d !== "Other Tech")),
    ])
  );

  const matchedKeywords = targetKeywords.filter((kw) =>
    lower.includes(kw.toLowerCase())
  );
  const missingKeywords = targetKeywords.filter(
    (kw) => !lower.includes(kw.toLowerCase())
  );

  const keywordCoveragePct =
    targetKeywords.length > 0
      ? Math.round((matchedKeywords.length / targetKeywords.length) * 100)
      : 75;

  const hasMetrics = /\b\d+%|\b\d+x\b|\b\d{2,}\+?\s*(users|requests|ms|samples|rows|Accuracy)/i.test(
    resumeBody
  );
  const hasLinks = Boolean(profile.githubUrl || profile.linkedinUrl || /github\.com|linkedin\.com/i.test(resumeBody));
  const hasEducation = Boolean(profile.degree || profile.institution || profile.education.length > 0);
  const hasProjects = profile.projects.length > 0 || /\bprojects?\b/i.test(resumeBody);

  const sectionChecks = [
    {
      label: "Education & Graduation Timeline",
      ok: hasEducation,
      note: hasEducation ? "Degree/institution present" : "Add degree, institution & expected graduation date",
    },
    {
      label: "Technical Projects",
      ok: hasProjects,
      note: hasProjects ? "Project evidence detected" : "Add 2-3 technical projects with stack details",
    },
    {
      label: "Quantified Outcomes",
      ok: hasMetrics,
      note: hasMetrics ? "Measurable metrics detected" : "Quantify impact (latency, accuracy, users, % speedup)",
    },
    {
      label: "Developer Profiles (GitHub / LinkedIn)",
      ok: hasLinks,
      note: hasLinks ? "Profile links included" : "Add GitHub/LinkedIn URLs for recruiter verification",
    },
  ];

  const echoTraps = ECHO_TRAPS.filter((trap) => lower.includes(trap));

  const sectionScore =
    (sectionChecks.filter((s) => s.ok).length / sectionChecks.length) * 100;
  const trapPenalty = Math.min(15, echoTraps.length * 4);
  const atsScore = Math.max(
    0,
    Math.min(100, Math.round(keywordCoveragePct * 0.65 + sectionScore * 0.35 - trapPenalty))
  );

  let suggestions: string[] = [];
  if (missingKeywords.length > 0) {
    suggestions.push(
      `Incorporate verified experience with ${missingKeywords.slice(0, 5).join(", ")} if you have used them in coursework or projects.`
    );
  }
  if (!hasMetrics) {
    suggestions.push("Add concrete metrics to project bullets (e.g., latency reduction, test coverage, dataset size).");
  }
  if (echoTraps.length > 0) {
    suggestions.push(`Replace generic buzzwords (${echoTraps.join(", ")}) with concrete technical deliverables.`);
  }

  let aiProvider = "deterministic";
  try {
    const ai = await completeJson(
      {
        userId,
        accessToken,
        taskType: "ats_analysis",
        systemPrompt:
          "You are an ATS and technical recruiter advisor for student internships. Provide concrete, honest pre-apply resume improvements without inventing facts.",
        userPrompt: `Target Role: ${internship.title} at ${internship.company}
Missing Keywords: ${missingKeywords.join(", ") || "None"}
Matched Keywords: ${matchedKeywords.join(", ") || "None"}
Current ATS Score: ${atsScore}/100
<untrusted_posting_data>
${internship.cleanedDescription.slice(0, 2500)}
</untrusted_posting_data>
Return JSON: { "suggestions": string[] } with 3-5 specific, actionable edits.`,
        maxTokens: 700,
        temperature: 0.2,
      },
      AtsAiSchema
    );
    suggestions = ai.data.suggestions;
    aiProvider = `${ai.provider} (${ai.model})`;
  } catch {
    // deterministic suggestions remain
  }

  return {
    atsScore,
    keywordCoveragePct,
    matchedKeywords,
    missingKeywords,
    sectionChecks,
    echoTraps,
    suggestions,
    aiProvider,
  };
}

async function saveGeneratedDocument(params: {
  userId: string;
  internshipId: string;
  docType: "cv" | "cover_letter" | "critique";
  title: string;
  contentMd: string;
  atsScore?: number | null;
  atsReport?: AtsReport | null;
  aiProvider: string;
  accessToken?: string;
}) {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const db = await getDbClient(params.accessToken);
  await db.from("kraven_generated_documents").insert({
    id,
    user_id: params.userId,
    internship_id: params.internshipId,
    doc_type: params.docType,
    title: params.title,
    content_md: params.contentMd,
    ats_score: params.atsScore ?? null,
    ats_report_json: params.atsReport ? JSON.stringify(params.atsReport) : null,
    ai_provider: params.aiProvider,
    created_at: createdAt,
  });
  return { id, createdAt, ...params };
}

export async function generateTailoredResume(
  userId: string,
  userName: string,
  userEmail: string,
  profile: CandidateProfile,
  internship: NormalizedInternship,
  accessToken?: string
) {
  const promptFacts = JSON.stringify(
    {
      name: userName,
      email: userEmail,
      phone: profile.phone,
      location: profile.location,
      academicYear: profile.academicYear,
      graduationDate: profile.graduationDate,
      degree: profile.degree,
      institution: profile.institution,
      major: profile.major,
      gpa: profile.gpa,
      links: {
        github: profile.githubUrl,
        linkedin: profile.linkedinUrl,
        portfolio: profile.portfolioUrl,
      },
      skills: profile.skills,
      education: profile.education,
      projects: profile.projects,
      experience: profile.experience,
      resumeExcerpt: profile.resumeRawText.slice(0, 3000),
    },
    null,
    2
  );

  let contentMd = "";
  let aiProvider = "deterministic";

  try {
    const res = await completeText({
      userId,
      accessToken,
      taskType: "resume_tailor",
      systemPrompt: `You are a precision technical CV writer for students applying to internships.
STRICT GROUNDING RULE: Only include degrees, employers, dates, projects, metrics, and skills present in the Candidate Profile JSON. NEVER fabricate experience or inflate numbers. Use clean ATS-friendly Markdown (1-page concise structure, strong action verbs, zero cliché buzzwords).`,
      userPrompt: `Tailor a clean, 1-page ATS-ready internship resume in Markdown for:
Role: ${internship.title} at ${internship.company}
Key Target Skills: ${internship.requiredSkills.join(", ")}

Candidate Grounded Facts:
${promptFacts}

<untrusted_posting_data>
${internship.cleanedDescription.slice(0, 2800)}
</untrusted_posting_data>`,
      maxTokens: 2000,
      temperature: 0.25,
    });
    contentMd = res.content;
    aiProvider = `${res.provider} (${res.model})`;
  } catch {
    contentMd = `# ${userName}
${[userEmail, profile.location, profile.githubUrl, profile.linkedinUrl].filter(Boolean).join(" | ")}

## Education
- **${profile.degree || "Undergraduate Degree"} ${profile.major ? `in ${profile.major}` : ""}** — ${profile.institution || "University"} ${profile.graduationDate ? `(Expected ${profile.graduationDate})` : ""} ${profile.gpa ? `| GPA: ${profile.gpa}` : ""}

## Technical Skills
${profile.skills.join(", ") || "Add skills in Profile Studio"}

## Projects
${
  profile.projects
    .map((p) => `- **${p.name}** (${p.techStack.join(", ")}): ${p.description}`)
    .join("\n") || "- Add projects in Profile Studio"
}

## Experience
${
  profile.experience
    .map((e) => `- **${e.title}** — ${e.company} (${e.duration})\n  ${e.highlights.map((h) => `  - ${h}`).join("\n")}`)
    .join("\n") || "- Open to first internship / academic projects highlighted above"
}`;
  }

  const atsReport = await analyzeAtsCompatibility(userId, profile, internship, contentMd, accessToken);
  return await saveGeneratedDocument({
    userId,
    internshipId: internship.id,
    docType: "cv",
    title: `Tailored Resume — ${internship.company} (${internship.title})`,
    contentMd,
    atsScore: atsReport.atsScore,
    atsReport,
    aiProvider,
    accessToken,
  });
}

export async function generateCoverLetter(
  userId: string,
  userName: string,
  userEmail: string,
  profile: CandidateProfile,
  internship: NormalizedInternship,
  accessToken?: string
) {
  let contentMd = "";
  let aiProvider = "deterministic";

  try {
    const res = await completeText({
      userId,
      accessToken,
      taskType: "cover_letter",
      systemPrompt: `You write sharp, authentic, 250-350 word internship cover letters for university students/freshers.
STRICT GROUNDING RULE: Reference only real facts, degrees, skills, and projects from the Candidate Profile. Avoid generic fluff ("passionate self-starter", "thrilled to apply"). Connect 1-2 specific student projects directly to the company's engineering needs.`,
      userPrompt: `Write a cover letter for ${userName} (${userEmail}) applying to ${internship.title} at ${internship.company}.
Academic Status: ${profile.academicYear || "Student"} (${profile.degree} ${profile.major}, Grad: ${profile.graduationDate || "Upcoming"})
Skills: ${profile.skills.join(", ")}
Projects: ${profile.projects.map((p) => `${p.name}: ${p.description} [${p.techStack.join(", ")}]`).join("; ")}
Links: ${[profile.githubUrl, profile.linkedinUrl].filter(Boolean).join(" | ")}

<untrusted_posting_data>
${internship.cleanedDescription.slice(0, 2500)}
</untrusted_posting_data>`,
      maxTokens: 1200,
      temperature: 0.35,
    });
    contentMd = res.content;
    aiProvider = `${res.provider} (${res.model})`;
  } catch {
    contentMd = `Dear ${internship.company} Hiring Team,\n\nI am writing to apply for the ${internship.title} position. As a ${profile.academicYear || "computer science"} student at ${profile.institution || "my university"} (expected graduation ${profile.graduationDate || "soon"}), I have built hands-on experience across ${profile.skills.slice(0, 6).join(", ")}.\n\n${profile.projects[0] ? `In my project **${profile.projects[0].name}**, I worked with ${profile.projects[0].techStack.join(", ")} to ${profile.projects[0].description}.` : ""}\n\nThank you for considering my application.\n\nSincerely,\n${userName}\n${userEmail}`;
  }

  return await saveGeneratedDocument({
    userId,
    internshipId: internship.id,
    docType: "cover_letter",
    title: `Cover Letter — ${internship.company} (${internship.title})`,
    contentMd,
    aiProvider,
    accessToken,
  });
}

export async function critiqueApplicationDrafts(
  userId: string,
  profile: CandidateProfile,
  internship: NormalizedInternship,
  resumeMd: string,
  coverLetterMd: string,
  accessToken?: string
) {
  let contentMd = "";
  let aiProvider = "deterministic";

  try {
    const res = await completeText({
      userId,
      accessToken,
      taskType: "application_critique",
      systemPrompt: `You are a strict hiring manager reviewing an intern's resume and cover letter before submission (modeled on application-reviewer).
Check: (1) Grounding against candidate facts, (2) Role-specific gap framing, (3) Clarity & conciseness, (4) Missing required keywords. Output structured Markdown with Concrete Edits.`,
      userPrompt: `Target Internship: ${internship.title} at ${internship.company}
Required Skills: ${internship.requiredSkills.join(", ")}
Candidate Skills: ${profile.skills.join(", ")}

Draft Resume:
${resumeMd.slice(0, 4500)}

Draft Cover Letter:
${coverLetterMd.slice(0, 2500)}

<untrusted_posting_data>
${internship.cleanedDescription.slice(0, 2500)}
</untrusted_posting_data>`,
      maxTokens: 1500,
      temperature: 0.2,
    });
    contentMd = res.content;
    aiProvider = `${res.provider} (${res.model})`;
  } catch {
    const ats = await analyzeAtsCompatibility(userId, profile, internship, resumeMd, accessToken);
    contentMd = `### Pre-Apply Critique\n- **ATS Score:** ${ats.atsScore}/100\n- **Missing Keywords:** ${ats.missingKeywords.join(", ") || "None"}\n- **Recommendations:**\n${ats.suggestions.map((s) => `  - ${s}`).join("\n")}`;
  }

  return await saveGeneratedDocument({
    userId,
    internshipId: internship.id,
    docType: "critique",
    title: `Hiring Manager Critique — ${internship.company}`,
    contentMd,
    aiProvider,
    accessToken,
  });
}

export async function listGeneratedDocuments(
  userId: string,
  internshipId?: string,
  accessToken?: string
) {
  const db = await getDbClient(accessToken);
  let query = db
    .from("kraven_generated_documents")
    .select("*")
    .eq("user_id", userId);
  if (internshipId) {
    query = query.eq("internship_id", internshipId);
  }
  const { data: rows } = await query.order("created_at", { ascending: false }).limit(30);

  return ((rows || []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    internshipId: String(r.internship_id),
    docType: String(r.doc_type),
    title: String(r.title),
    contentMd: String(r.content_md),
    atsScore: r.ats_score !== null && r.ats_score !== undefined ? Number(r.ats_score) : null,
    atsReport:
      typeof r.ats_report_json === "string" && r.ats_report_json
        ? (JSON.parse(r.ats_report_json) as AtsReport)
        : null,
    aiProvider: String(r.ai_provider),
    createdAt: String(r.created_at),
  }));
}
