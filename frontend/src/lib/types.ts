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

export const TARGET_CITIES_BY_REGION: ReadonlyArray<{
  region: string;
  cities: readonly string[];
}> = [
  {
    region: "India",
    cities: ["Bangalore", "Hyderabad", "Mumbai", "Pune", "Delhi NCR", "Chennai", "Kolkata"],
  },
  {
    region: "USA",
    cities: [
      "San Francisco",
      "New York",
      "Seattle",
      "Austin",
      "Boston",
      "Chicago",
      "Washington, D.C.",
      "Los Angeles",
    ],
  },
  {
    region: "Europe",
    cities: ["London", "Berlin", "Paris", "Amsterdam", "Dublin", "Munich", "Zurich", "Lisbon"],
  },
  {
    region: "Global / APAC & Canada",
    cities: ["Singapore", "Toronto", "Vancouver", "Sydney", "Tokyo", "Seoul", "Dubai"],
  },
] as const;

export const POPULAR_CITIES = [
  "Bangalore",
  "Hyderabad",
  "Mumbai",
  "Pune",
  "Delhi NCR",
  "San Francisco",
  "New York",
  "Seattle",
  "Austin",
  "London",
  "Berlin",
  "Paris",
  "Amsterdam",
  "Singapore",
  "Toronto",
] as const;

const CITY_ALIASES: Record<string, readonly string[]> = {
  bangalore: ["bangalore", "bengaluru", "blr"],
  hyderabad: ["hyderabad"],
  mumbai: ["mumbai", "bombay", "navi mumbai"],
  pune: ["pune"],
  "delhi ncr": ["delhi", "new delhi", "gurgaon", "gurugram", "noida", "ncr"],
  chennai: ["chennai", "madras"],
  kolkata: ["kolkata", "calcutta"],
  "san francisco": ["san francisco", "bay area", "palo alto", "mountain view", "menlo park", "sf"],
  "new york": ["new york", "nyc", "manhattan", "brooklyn"],
  seattle: ["seattle", "bellevue", "redmond"],
  austin: ["austin"],
  boston: ["boston", "cambridge, ma"],
  chicago: ["chicago"],
  "washington, d.c.": ["washington, d.c.", "washington, dc", "washington dc"],
  "los angeles": ["los angeles"],
  london: ["london"],
  berlin: ["berlin"],
  paris: ["paris"],
  amsterdam: ["amsterdam"],
  dublin: ["dublin"],
  munich: ["munich", "münchen"],
  zurich: ["zurich", "zürich"],
  lisbon: ["lisbon"],
  singapore: ["singapore"],
  toronto: ["toronto"],
  vancouver: ["vancouver"],
  sydney: ["sydney"],
  tokyo: ["tokyo"],
  seoul: ["seoul"],
  dubai: ["dubai"],
};

function cityTermMatches(term: string, hay: string): boolean {
  if (term.length <= 3) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`\\b${escaped}\\b`, "i").test(hay);
  }
  return hay.includes(term);
}

export function matchesCityFilter(location: string, title: string, cityQuery: string): boolean {
  const low = (cityQuery || "").trim().toLowerCase();
  if (!low) return true;
  const hay = `${location || ""} ${title || ""}`.toLowerCase();

  for (const [canonical, aliases] of Object.entries(CITY_ALIASES)) {
    if (low === canonical || aliases.includes(low)) {
      return cityTermMatches(canonical, hay) || aliases.some((a) => cityTermMatches(a, hay));
    }
  }
  return cityTermMatches(low, hay);
}
