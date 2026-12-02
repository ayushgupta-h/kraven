import { z } from "zod";
import { getDbClient } from "@/lib/db";
import { completeJson } from "@/lib/ai/orchestrator";
import type { CandidateProfile } from "./types";

interface ProfileRow {
  user_id: string;
  headline: string;
  phone: string;
  location: string;
  academic_year: string;
  graduation_date: string;
  gpa: string;
  degree: string;
  institution: string;
  major: string;
  github_url: string;
  linkedin_url: string;
  portfolio_url: string;
  work_authorization_json: string;
  languages_json: string;
  education_json: string;
  projects_json: string;
  experience_json: string;
  skills_json: string;
  target_domains_json: string;
  target_regions_json: string;
  preferred_work_modes_json: string;
  dealbreakers_json: string;
  resume_filename: string;
  resume_raw_text: string;
  recommended_roles_json: string;
  updated_at: string;
}

function safeJson<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function getOrCreateProfile(
  userId: string,
  accessToken?: string
): Promise<CandidateProfile> {
  const db = await getDbClient(accessToken);
  const { data: existingRow } = await db
    .from("kraven_profiles")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  let row = existingRow as ProfileRow | null;
  if (!row) {
    const now = new Date().toISOString();
    const { data: inserted } = await db
      .from("kraven_profiles")
      .upsert(
        {
          user_id: userId,
          updated_at: now,
          target_domains_json: JSON.stringify([
            "AI/ML Engineering",
            "Generative AI",
            "Software Development",
          ]),
          target_regions_json: JSON.stringify(["India", "Remote"]),
          preferred_work_modes_json: JSON.stringify(["remote", "hybrid", "onsite"]),
          languages_json: JSON.stringify([{ language: "English", level: "Professional" }]),
        },
        { onConflict: "user_id" }
      )
      .select("*")
      .single();
    row = inserted as ProfileRow;
  }

  return {
    userId: row.user_id,
    headline: row.headline || "",
    phone: row.phone || "",
    location: row.location || "",
    academicYear: row.academic_year || "",
    graduationDate: row.graduation_date || "",
    gpa: row.gpa || "",
    degree: row.degree || "",
    institution: row.institution || "",
    major: row.major || "",
    githubUrl: row.github_url || "",
    linkedinUrl: row.linkedin_url || "",
    portfolioUrl: row.portfolio_url || "",
    workAuthorization: safeJson(row.work_authorization_json, {}),
    languages: safeJson(row.languages_json, [{ language: "English", level: "Professional" }]),
    education: safeJson(row.education_json, []),
    projects: safeJson(row.projects_json, []),
    experience: safeJson(row.experience_json, []),
    skills: safeJson(row.skills_json, []),
    targetDomains: safeJson(row.target_domains_json, []),
    targetRegions: safeJson(row.target_regions_json, []),
    preferredWorkModes: safeJson(row.preferred_work_modes_json, []),
    dealbreakers: safeJson(row.dealbreakers_json, []),
    resumeFilename: row.resume_filename || "",
    resumeRawText: row.resume_raw_text || "",
    recommendedRoles: safeJson(row.recommended_roles_json, []),
    updatedAt: row.updated_at,
  };
}

export async function saveProfile(
  userId: string,
  patch: Partial<Omit<CandidateProfile, "userId" | "updatedAt">>,
  accessToken?: string
): Promise<CandidateProfile> {
  const existing = await getOrCreateProfile(userId, accessToken);
  const merged = { ...existing, ...patch };
  const now = new Date().toISOString();
  const db = await getDbClient(accessToken);

  await db
    .from("kraven_profiles")
    .update({
      headline: merged.headline,
      phone: merged.phone,
      location: merged.location,
      academic_year: merged.academicYear,
      graduation_date: merged.graduationDate,
      gpa: merged.gpa,
      degree: merged.degree,
      institution: merged.institution,
      major: merged.major,
      github_url: merged.githubUrl,
      linkedin_url: merged.linkedinUrl,
      portfolio_url: merged.portfolioUrl,
      work_authorization_json: JSON.stringify(merged.workAuthorization),
      languages_json: JSON.stringify(merged.languages),
      education_json: JSON.stringify(merged.education),
      projects_json: JSON.stringify(merged.projects),
      experience_json: JSON.stringify(merged.experience),
      skills_json: JSON.stringify(merged.skills),
      target_domains_json: JSON.stringify(merged.targetDomains),
      target_regions_json: JSON.stringify(merged.targetRegions),
      preferred_work_modes_json: JSON.stringify(merged.preferredWorkModes),
      dealbreakers_json: JSON.stringify(merged.dealbreakers),
      resume_filename: merged.resumeFilename,
      resume_raw_text: merged.resumeRawText,
      recommended_roles_json: JSON.stringify(merged.recommendedRoles),
      updated_at: now,
    })
    .eq("user_id", userId);

  return await getOrCreateProfile(userId, accessToken);
}

export const KNOWN_TECH_SKILLS = [
  "Python", "TypeScript", "JavaScript", "React", "Next.js", "Node.js", "PyTorch",
  "TensorFlow", "LangChain", "LangGraph", "RAG", "LLM", "Generative AI", "OpenAI",
  "Hugging Face", "Transformers", "Scikit-learn", "Pandas", "NumPy", "SQL",
  "PostgreSQL", "MongoDB", "Redis", "Docker", "Kubernetes", "AWS", "GCP", "Azure",
  "FastAPI", "Django", "Flask", "Express", "GraphQL", "REST API", "Go", "Rust",
  "Java", "Spring Boot", "C++", "C", "Git", "Linux", "Tailwind CSS", "HTML", "CSS",
  "Machine Learning", "Deep Learning", "NLP", "Computer Vision", "Fine-tuning",
  "Vector Databases", "Pinecone", "Qdrant", "Spark", "Airflow", "dbt", "Snowflake",
  "Kafka", "CI/CD", "GitHub Actions", "Terraform", "CUDA",
];

const optStr = z
  .string()
  .nullish()
  .transform((v) => v ?? "");

const ResumeExtractionSchema = z.object({
  headline: optStr,
  location: optStr,
  phone: optStr,
  academicYear: optStr,
  graduationDate: optStr,
  gpa: optStr,
  degree: optStr,
  institution: optStr,
  major: optStr,
  githubUrl: optStr,
  linkedinUrl: optStr,
  portfolioUrl: optStr,
  skills: z.array(z.string()).nullish().transform((v) => v ?? []),
  languages: z
    .array(z.object({ language: z.string(), level: optStr }))
    .nullish()
    .transform((v) => v ?? []),
  education: z
    .array(
      z.object({
        degree: optStr,
        institution: optStr,
        major: optStr,
        startYear: optStr,
        endYear: optStr,
        gpa: z.string().nullish().transform((v) => v ?? undefined),
      })
    )
    .nullish()
    .transform((v) => v ?? []),
  projects: z
    .array(
      z.object({
        name: optStr,
        description: optStr,
        techStack: z.array(z.string()).nullish().transform((v) => v ?? []),
        url: z.string().nullish().transform((v) => v ?? undefined),
      })
    )
    .nullish()
    .transform((v) => v ?? []),
  experience: z
    .array(
      z.object({
        title: optStr,
        company: optStr,
        duration: optStr,
        highlights: z.array(z.string()).nullish().transform((v) => v ?? []),
      })
    )
    .nullish()
    .transform((v) => v ?? []),
  targetDomains: z.array(z.string()).nullish().transform((v) => v ?? []),
  recommendedRoles: z.array(z.string()).nullish().transform((v) => v ?? []),
});

export function deterministicExtractResume(rawText: string) {
  const lower = rawText.toLowerCase();
  const skills = KNOWN_TECH_SKILLS.filter((s) => {
    const escaped = s.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, "i").test(lower);
  });

  const githubMatch = rawText.match(/https?:\/\/(?:www\.)?github\.com\/[A-Za-z0-9_-]+/i);
  const linkedinMatch = rawText.match(/https?:\/\/(?:www\.)?linkedin\.com\/in\/[A-Za-z0-9_-]+/i);
  const gradMatch = rawText.match(/(?:graduat(?:ion|ing)|expected|class of|batch)[:\s-]*((?:May|June|Dec|202\d)[^\n,;]{0,18})/i);
  const gpaMatch = rawText.match(/(?:CGPA|GPA)[:\s]*([0-9]+\.[0-9]+(?:\s*\/\s*(?:10|4\.0|4))?)/i);

  const recommendedRoles: string[] = [];
  if (skills.some((s) => ["PyTorch", "TensorFlow", "LLM", "RAG", "LangChain", "Generative AI"].includes(s))) {
    recommendedRoles.push("Generative AI Intern", "AI/ML Engineering Intern");
  }
  if (skills.some((s) => ["React", "Next.js", "TypeScript", "Tailwind CSS"].includes(s))) {
    recommendedRoles.push("Full-Stack Developer Intern", "Frontend Engineering Intern");
  }
  if (skills.some((s) => ["FastAPI", "Node.js", "Go", "PostgreSQL", "SQL"].includes(s))) {
    recommendedRoles.push("Backend Engineering Intern", "Software Development Intern");
  }
  if (recommendedRoles.length === 0) {
    recommendedRoles.push("Software Development Intern");
  }

  return {
    headline: "",
    location: "",
    phone: "",
    academicYear: "",
    graduationDate: gradMatch ? gradMatch[1].trim() : "",
    gpa: gpaMatch ? gpaMatch[1].trim() : "",
    degree: "",
    institution: "",
    major: "",
    githubUrl: githubMatch ? githubMatch[0] : "",
    linkedinUrl: linkedinMatch ? linkedinMatch[0] : "",
    portfolioUrl: "",
    skills,
    languages: [{ language: "English", level: "Professional" }],
    education: [],
    projects: [],
    experience: [],
    targetDomains: [],
    recommendedRoles,
  };
}

export async function extractTextFromUploadedFile(
  buffer: Buffer,
  filename: string
): Promise<string> {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".pdf")) {
    const { extractText } = await import("unpdf");
    const result = await extractText(new Uint8Array(buffer), { mergePages: true });
    return (result.text || "").trim();
  }
  if (lower.endsWith(".docx")) {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ buffer });
    return (result.value || "").trim();
  }
  if (lower.endsWith(".txt") || lower.endsWith(".md")) {
    return buffer.toString("utf8").trim();
  }
  throw new Error("Unsupported file format. Please upload a .pdf, .docx, .txt, or .md resume.");
}

export async function parseResumeWithAi(
  userId: string,
  rawText: string,
  accessToken?: string
): Promise<{ extracted: z.output<typeof ResumeExtractionSchema>; aiProvider: string }> {
  const fallback = deterministicExtractResume(rawText);
  try {
    const res = await completeJson(
      {
        userId,
        accessToken,
        taskType: "resume_parse",
        systemPrompt: `You extract structured student & candidate resume data strictly from the provided resume text. Never invent degrees, employers, GPA, graduation dates, or URLs not present in the resume. Suggest 3-6 suitable internship role titles based strictly on the skills and projects found.`,
        userPrompt: `Extract JSON with keys: headline, location, phone, academicYear (e.g. "3rd Year Undergraduate", "Final Year B.Tech", "Masters Year 1"), graduationDate, gpa, degree, institution, major, githubUrl, linkedinUrl, portfolioUrl, skills (string[]), languages ([{language, level}]), education ([{degree, institution, major, startYear, endYear, gpa}]), projects ([{name, description, techStack, url}]), experience ([{title, company, duration, highlights}]), targetDomains (choose from: AI/ML Engineering, Generative AI, Data Science, Software Development, Full-Stack Development, Backend Engineering, Research Internships, Open-Source Internships), recommendedRoles (string[]).\n\n<resume_text>\n${rawText.slice(0, 12000)}\n</resume_text>`,
        maxTokens: 2500,
        temperature: 0.1,
      },
      ResumeExtractionSchema
    );
    const mergedSkills = Array.from(
      new Set([...(res.data.skills ?? []), ...fallback.skills])
    );
    return {
      extracted: {
        ...res.data,
        skills: mergedSkills,
        githubUrl: res.data.githubUrl || fallback.githubUrl,
        linkedinUrl: res.data.linkedinUrl || fallback.linkedinUrl,
      },
      aiProvider: `${res.provider} (${res.model})`,
    };
  } catch {
    return { extracted: fallback, aiProvider: "deterministic" };
  }
}
