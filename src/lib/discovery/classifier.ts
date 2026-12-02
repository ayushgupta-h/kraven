import { runPostingGuard } from "@/lib/guards/posting-guard";
import { KNOWN_TECH_SKILLS } from "@/lib/profile/profile-service";
import type {
  InternshipRegion,
  InternshipStatus,
  OpportunityType,
  PaidStatus,
  RawDiscoveredInternship,
  WorkMode,
} from "./types";

const INTERNSHIP_KEYWORDS =
  /\b(intern|internship|co-op|coop|apprentice|apprenticeship|trainee|summer analyst|student researcher|working student|werkstudent|stage|stagiaire|gsoc|outreachy|lfx mentorship|fresher|new grad|entry[- ]level)\b/i;

const STRICT_INTERN_TITLE_RX =
  /\b(intern|internship|co-op|coop|apprentice|apprenticeship|trainee|summer analyst|student researcher|working student|werkstudent|stage|stagiaire|gsoc|outreachy|lfx mentorship)\b/i;

const CLOSED_PATTERNS = [
  /no longer accepting applications/i,
  /this (job|position|role|internship) has (been )?(closed|filled|expired)/i,
  /applications? (are|is) closed/i,
  /position filled/i,
];

export function isInternshipCandidate(title: string, description: string): boolean {
  if (INTERNSHIP_KEYWORDS.test(title)) return true;
  // For descriptions without intern in title, require strong internship context
  const snippet = description.slice(0, 1800);
  return /\b(internship|summer intern|co-op program|currently enrolled|pursuing (a )?(bachelor|master|b\.tech|m\.tech|phd))\b/i.test(
    snippet
  );
}

export function isJobCandidate(title: string, description: string): boolean {
  const cleanTitle = title.trim();
  if (!cleanTitle || cleanTitle.length < 3) return false;
  if (STRICT_INTERN_TITLE_RX.test(cleanTitle)) return false;
  if (/\b(summer internship|internship program|co-op program)\b/i.test(description.slice(0, 600))) {
    return false;
  }
  return true;
}

export function matchesOpportunityType(
  opportunityType: OpportunityType,
  title: string,
  description: string
): boolean {
  return opportunityType === "job"
    ? isJobCandidate(title, description)
    : isInternshipCandidate(title, description);
}

const NON_TECH_TITLE_RX =
  /\b(people team|human resources|\bhr\b|recruit(?:er|ing)|talent|sales|account executive|legal|counsel|accounting|accountant|payroll|marketing|communications|public relations|brand|policy|operations coordinator)\b/i;

export function classifyDomains(title: string, description: string): string[] {
  const titleLower = title.toLowerCase();
  const isExplicitNonTech =
    NON_TECH_TITLE_RX.test(titleLower) &&
    !/\b(software|engineer|developer|ai|ml|data|research|scientist|security|full[- ]?stack|backend|frontend)\b/i.test(
      titleLower
    );

  if (isExplicitNonTech) {
    return ["Other Tech"];
  }

  const hay = `${title}\n${description.slice(0, 2200)}`.toLowerCase();
  const tags: string[] = [];

  if (/\b(gen\s*ai|generative ai|llm|large language model|rag|langchain|langgraph|prompt engineer|diffusion|agentic)\b/i.test(hay)) {
    tags.push("Generative AI");
  }
  if (
    /\b(machine learning|deep learning|pytorch|tensorflow|nlp|computer vision|neural network|reinforcement learning|ai engineer|ml engineer|artificial intelligence)\b/i.test(
      hay
    ) ||
    /\b(ai|ml)\b/i.test(titleLower)
  ) {
    tags.push("AI/ML Engineering");
  }
  if (/\b(data scien|data analy|pandas|scikit|tableau|power bi|statistic|etl|data engineer)\b/i.test(hay)) {
    tags.push("Data Science");
  }
  if (/\b(full[- ]?stack|next\.js|mern|react.*node|frontend.*backend)\b/i.test(hay)) {
    tags.push("Full-Stack Development");
  }
  if (/\b(backend|back[- ]end|microservice|fastapi|django|spring boot|distributed systems|postgresql|redis)\b/i.test(hay)) {
    tags.push("Backend Engineering");
  }
  if (/\b(research intern|research scientist|arxiv|publications|phd|fellowship)\b/i.test(hay)) {
    tags.push("Research Internships");
  }
  if (/\b(open[- ]?source|gsoc|google summer of code|lfx|outreachy|cncf|apache|mozilla)\b/i.test(hay)) {
    tags.push("Open-Source Internships");
  }
  if (
    /\b(software engineer|software developer|\bswe\b|\bsde\b|frontend|front[- ]end|react|typescript|mobile|ios|android)\b/i.test(
      hay
    ) ||
    /\b(software|engineer|developer)\b/i.test(titleLower)
  ) {
    tags.push("Software Development");
  }

  if (tags.length === 0) {
    tags.push("Other Tech");
  }
  return Array.from(new Set(tags));
}

export function classifyWorkMode(location: string, text: string, explicit?: WorkMode): WorkMode {
  if (explicit) return explicit;
  const hay = `${location} ${text.slice(0, 1200)}`.toLowerCase();
  if (/\bhybrid\b/.test(hay)) return "hybrid";
  if (/\b(remote|work from home|wfh|distributed|anywhere)\b/.test(hay)) return "remote";
  return "onsite";
}

const INDIA_RX =
  /\b(india|bengaluru|bangalore|hyderabad|pune|mumbai|delhi|ncr|noida|gurgaon|gurugram|chennai|kolkata|ahmedabad)\b/i;
const USA_RX =
  /\b(usa|u\.s\.a\.|united states|u\.s\.|san francisco|new york|nyc|seattle|austin|boston|california|texas|washington|chicago|bay area|mountain view|palo alto|menlo park|los angeles|atlanta|denver|redmond)\b|,\s*(ca|ny|tx|wa|ma|il|co|ga|va|nc|nj|pa|fl|or)\b/i;
const EUROPE_RX =
  /\b(europe|emea|uk|u\.k\.|united kingdom|london|lisbon|portugal|belgrade|serbia|germany|berlin|munich|france|paris|netherlands|amsterdam|switzerland|zurich|ireland|dublin|spain|madrid|barcelona|poland|warsaw|sweden|stockholm|denmark|copenhagen|austria|vienna|italy|milan|finland|helsinki|norway|oslo|belgium|brussels|prague|czech)\b|,\s*(uk|pt|de|fr|nl|ch|ie|es|pl|se|dk)\b/i;

export function classifyRegion(
  location: string,
  text: string,
  title = ""
): InternshipRegion {
  const primary = `${title} ${location}`;
  if (INDIA_RX.test(primary)) return "India";
  if (USA_RX.test(primary)) return "USA";
  if (EUROPE_RX.test(primary)) return "Europe";

  const fallback = text.slice(0, 800);
  if (INDIA_RX.test(fallback)) return "India";
  if (USA_RX.test(fallback)) return "USA";
  if (EUROPE_RX.test(fallback)) return "Europe";
  return "Global";
}

export function extractStipend(text: string, explicit?: string): {
  isPaid: PaidStatus;
  stipendMin: number | null;
  stipendMax: number | null;
  stipendCurrency: string;
  stipendText: string;
} {
  const source = `${explicit || ""}\n${text.slice(0, 3000)}`;
  if (/\bunpaid\b|\bno compensation\b|\bvolunteer\b/i.test(source)) {
    return {
      isPaid: "unpaid",
      stipendMin: 0,
      stipendMax: 0,
      stipendCurrency: "",
      stipendText: "Unpaid",
    };
  }

  // Match INR / USD / EUR / GBP compensation ranges or single figures
  const inrMatch = source.match(/(?:₹|INR|Rs\.?)\s*([\d,]+)(?:\s*[-–to]+\s*(?:₹|INR|Rs\.?)?\s*([\d,]+))?(?:\s*\/?\s*(?:mo|month|m|week))?/i);
  if (inrMatch) {
    const min = parseFloat(inrMatch[1].replace(/,/g, ""));
    const max = inrMatch[2] ? parseFloat(inrMatch[2].replace(/,/g, "")) : min;
    return {
      isPaid: "paid",
      stipendMin: min,
      stipendMax: max,
      stipendCurrency: "INR",
      stipendText: inrMatch[0].trim(),
    };
  }

  const usdMatch = source.match(/\$\s*([\d,]+(?:\.\d+)?)\s*(k)?(?:\s*[-–to]+\s*\$?\s*([\d,]+(?:\.\d+)?)\s*(k)?)?(?:\s*\/?\s*(?:hr|hour|wk|week|mo|month|yr|year))?/i);
  if (usdMatch) {
    const mult1 = usdMatch[2] ? 1000 : 1;
    const mult2 = usdMatch[4] ? 1000 : 1;
    const min = parseFloat(usdMatch[1].replace(/,/g, "")) * mult1;
    const max = usdMatch[3] ? parseFloat(usdMatch[3].replace(/,/g, "")) * mult2 : min;
    if (min >= 10) {
      return {
        isPaid: "paid",
        stipendMin: min,
        stipendMax: max,
        stipendCurrency: "USD",
        stipendText: usdMatch[0].trim(),
      };
    }
  }

  const eurMatch = source.match(/(?:€|EUR|£|GBP)\s*([\d,]+)(?:\s*[-–to]+\s*([\d,]+))?(?:\s*\/?\s*(?:hr|hour|mo|month|yr|year))?/i);
  if (eurMatch) {
    const min = parseFloat(eurMatch[1].replace(/,/g, ""));
    const max = eurMatch[2] ? parseFloat(eurMatch[2].replace(/,/g, "")) : min;
    const cur = /£|GBP/i.test(eurMatch[0]) ? "GBP" : "EUR";
    return {
      isPaid: "paid",
      stipendMin: min,
      stipendMax: max,
      stipendCurrency: cur,
      stipendText: eurMatch[0].trim(),
    };
  }

  if (/\b(paid internship|competitive stipend|monthly stipend|salary|compensation)\b/i.test(source)) {
    return {
      isPaid: "paid",
      stipendMin: null,
      stipendMax: null,
      stipendCurrency: "",
      stipendText: "Paid (amount not specified)",
    };
  }

  return {
    isPaid: "unspecified",
    stipendMin: null,
    stipendMax: null,
    stipendCurrency: "",
    stipendText: "Not specified",
  };
}

export function extractDuration(text: string, opportunityType: OpportunityType = "internship"): string {
  const m = text.match(
    /\b(\d{1,2}\s*(?:-|to)\s*\d{1,2}\s*(?:weeks?|months?)|\d{1,2}\s*(?:weeks?|months?)|summer\s+202\d|fall\s+202\d|spring\s+202\d|winter\s+202\d)\b/i
  );
  if (m) return m[0].trim();
  return opportunityType === "job" ? "Full-Time" : "Not specified";
}

export function extractExperienceLevel(
  title: string,
  text: string,
  opportunityType: OpportunityType = "internship"
): string {
  const hay = `${title}\n${text.slice(0, 1500)}`.toLowerCase();
  if (opportunityType === "job") {
    if (/\b(senior|sr\.|staff|principal|lead|architect|distinguished)\b/.test(hay)) {
      return "Senior / Staff";
    }
    if (/\b(phd|research scientist|postdoc)\b/.test(hay)) return "Research / PhD";
    if (/\b(junior|jr\.|entry[- ]level|associate|new grad|0[-–]2 years)\b/.test(hay)) {
      return "Entry / Junior";
    }
    if (/\b(mid[- ]level|engineer ii|sde ii|swe ii|2\+|3\+|4\+\s*years)\b/.test(hay)) {
      return "Mid-Level";
    }
    return "Full-Time / Mid-Level";
  }

  if (/\b(phd|doctoral)\b/.test(hay)) return "Graduate / PhD";
  if (/\b(master|ms|m\.tech|m\.sc)\b/.test(hay)) return "Graduate / Masters";
  if (/\b(fresher|new grad|graduate trainee|0[-–]1 year)\b/.test(hay)) return "Fresher / New Grad";
  if (/\b(undergrad|bachelor|b\.tech|b\.e\.|student|currently enrolled)\b/.test(hay)) {
    return "Student / Undergrad";
  }
  return "Student / Fresher";
}

export function extractDeadline(text: string, explicit?: string): string | null {
  const candidate = explicit || "";
  if (candidate && /^\d{4}-\d{2}-\d{2}$/.test(candidate)) return candidate;

  const rx =
    /(?:application\s+deadline|apply\s+by|closing\s+date|deadline|closes\s+on)[:\s-]*([A-Za-z]+\s+\d{1,2},?\s+202\d|\d{4}-\d{2}-\d{2}|\d{1,2}\s+[A-Za-z]+\s+202\d)/i;
  const m = text.match(rx);
  if (!m) return null;

  const parsed = Date.parse(m[1]);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString().slice(0, 10);
}

export function extractContactEmail(text: string): string {
  const m = text.match(
    /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/
  );
  if (!m) return "";
  const email = m[0];
  if (/example\.com|noreply|no-reply|sentry\.io/i.test(email)) return "";
  return email;
}

export function extractEligibilityNotes(text: string): {
  eligibilityNotes: string;
  academicRequirement: string;
} {
  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 15 && s.length < 280);

  const elig = sentences.filter((s) =>
    /\b(authorized to work|work authorization|visa|sponsorship|citizen|permanent resident|eligible|must reside)\b/i.test(
      s
    )
  );
  const acad = sentences.filter((s) =>
    /\b(currently enrolled|pursuing|bachelor|master|phd|graduating|graduation|202[5-9]|final year|penultimate|cgpa|gpa)\b/i.test(
      s
    )
  );

  return {
    eligibilityNotes: elig.slice(0, 2).join(" ") || "Not specified in posting",
    academicRequirement: acad.slice(0, 2).join(" ") || "Not specified in posting",
  };
}

export function extractRequiredSkills(title: string, text: string): string[] {
  const hay = `${title}\n${text.slice(0, 4500)}`.toLowerCase();
  const matched = KNOWN_TECH_SKILLS.filter((skill) => {
    const escaped = skill.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, "i").test(hay);
  });
  return Array.from(new Set(matched)).slice(0, 18);
}

export function classifyRawInternship(
  raw: RawDiscoveredInternship,
  defaultType: OpportunityType = "internship"
) {
  const opportunityType: OpportunityType = raw.opportunityType ?? defaultType;
  const guard = runPostingGuard(raw.rawDescription, raw.format ?? "text");
  const cleaned = guard.cleanedText;
  const location = (raw.location || "").trim() || "Not specified";
  const deadline = extractDeadline(cleaned, raw.explicitDeadline);

  const isClosedText = CLOSED_PATTERNS.some((rx) => rx.test(cleaned));
  const isPastDeadline =
    deadline !== null && deadline < new Date().toISOString().slice(0, 10);
  const isAccepting = !isClosedText && !isPastDeadline && guard.verdict !== "refused";
  const status: InternshipStatus = !isAccepting ? "expired" : "active";

  const stipend = extractStipend(cleaned, raw.explicitStipend);
  const { eligibilityNotes, academicRequirement } = extractEligibilityNotes(cleaned);

  return {
    opportunityType,
    title: raw.title.trim().slice(0, 180),
    company: raw.company.trim().slice(0, 120) || "Unknown Company",
    sourceName: raw.sourceName,
    sourceType: raw.sourceType,
    sourceUrl: raw.sourceUrl,
    applyUrl: raw.applyUrl || raw.sourceUrl,
    domainTags: classifyDomains(raw.title, cleaned),
    workMode: classifyWorkMode(location, cleaned, raw.explicitWorkMode),
    region: classifyRegion(location, cleaned, raw.title),
    location,
    isPaid: stipend.isPaid,
    stipendMin: stipend.stipendMin,
    stipendMax: stipend.stipendMax,
    stipendCurrency: stipend.stipendCurrency,
    stipendText: stipend.stipendText,
    duration: extractDuration(cleaned, opportunityType),
    requiredSkills: extractRequiredSkills(raw.title, cleaned),
    experienceLevel: extractExperienceLevel(raw.title, cleaned, opportunityType),
    eligibilityNotes,
    academicRequirement,
    deadline,
    isAcceptingApplications: isAccepting,
    status,
    guardVerdict: guard.verdict,
    guardFlags: guard.flags,
    cleanedDescription: cleaned.slice(0, 15000),
    contactEmail: extractContactEmail(cleaned),
  };
}
