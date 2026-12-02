export type OpportunityType = "internship" | "job";
export type WorkMode = "remote" | "hybrid" | "onsite";
export type InternshipRegion = "India" | "USA" | "Europe" | "Global";
export type PaidStatus = "paid" | "unpaid" | "unspecified";
export type InternshipStatus = "active" | "expired" | "unreachable";

export interface RawDiscoveredInternship {
  title: string;
  company: string;
  sourceName: string;
  sourceType: "firecrawl" | "greenhouse" | "lever" | "ashby" | "remotive" | "arbeitnow";
  sourceUrl: string;
  applyUrl?: string;
  location?: string;
  rawDescription: string;
  format?: "html" | "text";
  postedAt?: string;
  explicitDeadline?: string;
  explicitWorkMode?: WorkMode;
  explicitStipend?: string;
  opportunityType?: OpportunityType;
}

export interface NormalizedInternship {
  id: string;
  userId: string;
  opportunityType: OpportunityType;
  canonicalKey: string;
  title: string;
  company: string;
  sourceName: string;
  sourceType: string;
  sourceUrl: string;
  applyUrl: string;
  domainTags: string[];
  workMode: WorkMode;
  region: InternshipRegion;
  location: string;
  isPaid: PaidStatus;
  stipendMin: number | null;
  stipendMax: number | null;
  stipendCurrency: string;
  stipendText: string;
  duration: string;
  requiredSkills: string[];
  experienceLevel: string;
  eligibilityNotes: string;
  academicRequirement: string;
  deadline: string | null;
  isAcceptingApplications: boolean;
  status: InternshipStatus;
  unreachableAttempts: number;
  firstUnreachableAt: string | null;
  lastCheckedAt: string | null;
  guardVerdict: "clean" | "warning" | "refused";
  guardFlags: string[];
  cleanedDescription: string;
  contactEmail: string;
  discoveredAt: string;
  updatedAt: string;
}

export interface DiscoveryRequest {
  opportunityType?: OpportunityType;
  query: string;
  domains: string[];
  regions: string[];
  sources: Array<"firecrawl" | "greenhouse" | "lever" | "ashby" | "remotive" | "arbeitnow">;
  customUrls: string[];
}
