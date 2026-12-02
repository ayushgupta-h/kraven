import { waitForHostSlot } from "@/lib/security/rate-limiter";
import { matchesOpportunityType } from "../classifier";
import type { OpportunityType, RawDiscoveredInternship } from "../types";

export async function fetchRemotiveInternships(
  query: string,
  opportunityType: OpportunityType = "internship"
): Promise<RawDiscoveredInternship[]> {
  await waitForHostSlot("remotive.com", 350);
  const search =
    opportunityType === "job"
      ? query.trim() || "software engineer"
      : query
      ? `intern ${query}`
      : "intern";
  const url = `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(search)}&limit=30`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) return [];

  const data = (await res.json()) as {
    jobs?: Array<{
      title?: string;
      company_name?: string;
      url?: string;
      candidate_required_location?: string;
      salary?: string;
      description?: string;
      publication_date?: string;
      job_type?: string;
    }>;
  };

  const out: RawDiscoveredInternship[] = [];
  for (const job of data.jobs ?? []) {
    const title = job.title || "";
    const desc = job.description || "";
    if (!matchesOpportunityType(opportunityType, `${title} ${job.job_type || ""}`, desc)) continue;
    out.push({
      title,
      company: job.company_name || "Remote Company",
      sourceName: "Remotive",
      sourceType: "remotive",
      sourceUrl: job.url || "https://remotive.com",
      applyUrl: job.url,
      location: job.candidate_required_location || "Remote",
      rawDescription: desc || title,
      format: "html",
      explicitWorkMode: "remote",
      explicitStipend: job.salary || undefined,
      postedAt: job.publication_date,
      opportunityType,
    });
  }
  return out;
}

export async function fetchArbeitnowInternships(
  opportunityType: OpportunityType = "internship"
): Promise<RawDiscoveredInternship[]> {
  await waitForHostSlot("arbeitnow.com", 350);
  const out: RawDiscoveredInternship[] = [];
  const cap = opportunityType === "job" ? 35 : 1000;

  for (const page of [1, 2]) {
    if (out.length >= cap) break;
    const res = await fetch(`https://www.arbeitnow.com/api/job-board-api?page=${page}`, {
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) break;
    const data = (await res.json()) as {
      data?: Array<{
        title?: string;
        company_name?: string;
        url?: string;
        location?: string;
        remote?: boolean;
        description?: string;
        job_types?: string[];
        created_at?: number;
      }>;
    };

    for (const job of data.data ?? []) {
      if (out.length >= cap) break;
      const title = job.title || "";
      const desc = job.description || "";
      const jt = (job.job_types ?? []).join(" ");
      if (!matchesOpportunityType(opportunityType, `${title} ${jt}`, desc)) continue;
      out.push({
        title,
        company: job.company_name || "European Tech",
        sourceName: "Arbeitnow",
        sourceType: "arbeitnow",
        sourceUrl: job.url || "https://www.arbeitnow.com",
        applyUrl: job.url,
        location: job.location || (job.remote ? "Remote (Europe)" : "Europe"),
        rawDescription: desc || title,
        format: "html",
        explicitWorkMode: job.remote ? "remote" : undefined,
        postedAt: job.created_at ? new Date(job.created_at * 1000).toISOString() : undefined,
        opportunityType,
      });
    }
  }

  return out;
}
