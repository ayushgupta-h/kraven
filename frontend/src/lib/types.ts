export type OpportunityType = "internship" | "job";
export type WorkMode = "remote" | "hybrid" | "onsite";
export type InternshipRegion = "India" | "USA" | "Europe" | "Global";
export type PaidStatus = "paid" | "unpaid" | "unspecified";
export type InternshipStatus = "active" | "expired" | "unreachable";

export interface ProjectItem {
  name: string;
  description: string;
  techStack: string[];
  url?: string;
}

export interface ExperienceItem {
  title: string;
  company: string;
  duration: string;
  highlights: string[];
}

export interface EducationItem {
  degree: string;
  institution: string;
  major: string;
  startYear: string;
  endYear: string;
  gpa?: string;
}

export interface LanguageItem {
  language: string;
  level: string;
}

export interface CandidateProfile {
  userId: string;
  headline: string;
  phone: string;
  location: string;
  academicYear: string;
  graduationDate: string;
  gpa: string;
  degree: string;
  institution: string;
  major: string;
  githubUrl: string;
  linkedinUrl: string;
  portfolioUrl: string;
  workAuthorization: Record<string, string>;
  languages: LanguageItem[];
  education: EducationItem[];
  projects: ProjectItem[];
  experience: ExperienceItem[];
  skills: string[];
  targetDomains: string[];
  targetRegions: string[];
  preferredWorkModes: string[];
  dealbreakers: string[];
  resumeFilename: string;
  resumeRawText: string;
  recommendedRoles: string[];
  updatedAt: string;
}

export const INTERNSHIP_DOMAINS = [
  "AI/ML Engineering",
  "Generative AI",
  "Data Science",
  "Software Development",
  "Full-Stack Development",
  "Backend Engineering",
  "Research Internships",
  "Open-Source Internships",
  "Other Tech",
] as const;

export const TARGET_REGIONS = ["India", "USA", "Europe", "Remote"] as const;
export const WORK_MODES = ["remote", "hybrid", "onsite"] as const;
