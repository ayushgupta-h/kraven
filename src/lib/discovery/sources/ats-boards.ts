import { waitForHostSlot } from "@/lib/security/rate-limiter";
import { matchesOpportunityType } from "../classifier";
import type { OpportunityType, RawDiscoveredInternship } from "../types";

const TECH_JOB_TITLE_RX =
  /\b(software|engineer|developer|ai|ml|data|research|scientist|security|backend|back[- ]?end|frontend|front[- ]?end|full[- ]?stack|cloud|devops|infra|platform|mlops|llm|systems|mobile|ios|android|architect|sre)\b/i;

function shouldKeepAtsJob(
  opportunityType: OpportunityType,
  title: string,
  commitmentOrEmp: string,
  description: string,
  query?: string
): boolean {
  if (!matchesOpportunityType(opportunityType, `${title} ${commitmentOrEmp}`, description)) {
    return false;
  }
  if (opportunityType === "job") {
    const queryTokens = (query || "")
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    const titleLower = title.toLowerCase();
    const matchesQuery =
      queryTokens.length > 0 && queryTokens.some((tok) => titleLower.includes(tok));
    if (!TECH_JOB_TITLE_RX.test(title) && !matchesQuery) {
      return false;
    }
  }
  return true;
}

export const DEFAULT_GREENHOUSE_BOARDS = [
  { token: "cloudflare", name: "Cloudflare" },
  { token: "databricks", name: "Databricks" },
  { token: "stripe", name: "Stripe" },
  { token: "figma", name: "Figma" },
  { token: "scaleai", name: "Scale AI" },
  { token: "coinbase", name: "Coinbase" },
  { token: "anthropic", name: "Anthropic" },
  { token: "datadog", name: "Datadog" },
  { token: "discord", name: "Discord" },
  { token: "duolingo", name: "Duolingo" },
];

export const DEFAULT_LEVER_BOARDS = [
  { token: "palantir", name: "Palantir" },
  { token: "mistral", name: "Mistral AI" },
  { token: "cohere", name: "Cohere" },
  { token: "plaid", name: "Plaid" },
  { token: "spotify", name: "Spotify" },
];

export const DEFAULT_ASHBY_BOARDS = [
  { token: "openai", name: "OpenAI" },
  { token: "perplexity", name: "Perplexity" },
  { token: "linear", name: "Linear" },
  { token: "ramp", name: "Ramp" },
  { token: "replit", name: "Replit" },
  { token: "elevenlabs", name: "ElevenLabs" },
  { token: "runway", name: "Runway" },
];

function formatBoardCompany(token: string): string {
  return token
    .split(/[-_]/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ""))
    .join(" ");
}

export async function fetchGreenhouseBoard(
  token: string,
  companyName?: string,
  opportunityType: OpportunityType = "internship",
  query?: string
): Promise<RawDiscoveredInternship[]> {
  await waitForHostSlot("boards-api.greenhouse.io", 200);
  const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(
    token
  )}/jobs?content=true`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) return [];

  const data = (await res.json()) as {
    jobs?: Array<{
      id: number;
      title?: string;
      absolute_url?: string;
      location?: { name?: string };
      content?: string;
      updated_at?: string;
    }>;
  };

  const results: RawDiscoveredInternship[] = [];
  const cap = opportunityType === "job" ? 18 : 1000;
  for (const job of data.jobs ?? []) {
    if (results.length >= cap) break;
    const title = job.title || "";
    const content = job.content || "";
    if (!shouldKeepAtsJob(opportunityType, title, "", content, query)) continue;
    results.push({
      title,
      company: companyName || formatBoardCompany(token),
      sourceName: `Greenhouse (${companyName || token})`,
      sourceType: "greenhouse",
      sourceUrl: job.absolute_url || `https://boards.greenhouse.io/${token}/jobs/${job.id}`,
      applyUrl: job.absolute_url,
      location: job.location?.name || "Not specified",
      rawDescription: content || title,
      format: "html",
      postedAt: job.updated_at,
      opportunityType,
    });
  }
  return results;
}

export async function fetchLeverBoard(
  token: string,
  companyName?: string,
  opportunityType: OpportunityType = "internship",
  query?: string
): Promise<RawDiscoveredInternship[]> {
  await waitForHostSlot("api.lever.co", 200);
  const url = `https://api.lever.co/v0/postings/${encodeURIComponent(token)}?mode=json`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) return [];

  const jobs = (await res.json()) as Array<{
    text?: string;
    hostedUrl?: string;
    applyUrl?: string;
    workplaceType?: string;
    categories?: { location?: string; commitment?: string; team?: string };
    descriptionPlain?: string;
    lists?: Array<{ text?: string; content?: string }>;
    createdAt?: number;
  }>;

  if (!Array.isArray(jobs)) return [];

  const results: RawDiscoveredInternship[] = [];
  const cap = opportunityType === "job" ? 18 : 1000;
  for (const job of jobs) {
    if (results.length >= cap) break;
    const title = job.text || "";
    const listText = (job.lists ?? [])
      .map((l) => `${l.text || ""}\n${l.content || ""}`)
      .join("\n");
    const desc = `${job.descriptionPlain || ""}\n${listText}`;
    const commitment = job.categories?.commitment || "";
    if (!shouldKeepAtsJob(opportunityType, title, commitment, desc, query)) continue;

    const wp = (job.workplaceType || "").toLowerCase();
    const explicitWorkMode =
      wp === "remote" ? "remote" : wp === "hybrid" ? "hybrid" : wp === "on-site" ? "onsite" : undefined;

    results.push({
      title,
      company: companyName || formatBoardCompany(token),
      sourceName: `Lever (${companyName || token})`,
      sourceType: "lever",
      sourceUrl: job.hostedUrl || `https://jobs.lever.co/${token}`,
      applyUrl: job.applyUrl || job.hostedUrl,
      location: job.categories?.location || "Not specified",
      rawDescription: desc || title,
      format: "html",
      explicitWorkMode,
      postedAt: job.createdAt ? new Date(job.createdAt).toISOString() : undefined,
      opportunityType,
    });
  }
  return results;
}

export async function fetchAshbyBoard(
  token: string,
  companyName?: string,
  opportunityType: OpportunityType = "internship",
  query?: string
): Promise<RawDiscoveredInternship[]> {
  await waitForHostSlot("api.ashbyhq.com", 200);
  const url = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(token)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) return [];

  const data = (await res.json()) as {
    jobs?: Array<{
      title?: string;
      location?: string;
      isRemote?: boolean;
      employmentType?: string;
      jobUrl?: string;
      applyUrl?: string;
      descriptionHtml?: string;
      descriptionPlain?: string;
      publishedAt?: string;
    }>;
  };

  const results: RawDiscoveredInternship[] = [];
  const cap = opportunityType === "job" ? 18 : 1000;
  for (const job of data.jobs ?? []) {
    if (results.length >= cap) break;
    const title = job.title || "";
    const desc = job.descriptionPlain || job.descriptionHtml || "";
    const emp = job.employmentType || "";
    if (!shouldKeepAtsJob(opportunityType, title, emp, desc, query)) continue;

    results.push({
      title,
      company: companyName || formatBoardCompany(token),
      sourceName: `Ashby (${companyName || token})`,
      sourceType: "ashby",
      sourceUrl: job.jobUrl || `https://jobs.ashbyhq.com/${token}`,
      applyUrl: job.applyUrl || job.jobUrl,
      location: job.location || (job.isRemote ? "Remote" : "Not specified"),
      rawDescription: job.descriptionHtml || job.descriptionPlain || title,
      format: job.descriptionHtml ? "html" : "text",
      explicitWorkMode: job.isRemote ? "remote" : undefined,
      postedAt: job.publishedAt,
      opportunityType,
    });
  }
  return results;
}

/**
 * Recognizes custom ATS URLs (Greenhouse, Lever, Ashby) so we can query their fast structured APIs directly.
 */
export async function tryFetchCustomAtsUrl(
  rawUrl: string,
  opportunityType: OpportunityType = "internship",
  query?: string
): Promise<{ handled: boolean; items: RawDiscoveredInternship[] }> {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    const segs = u.pathname.split("/").filter(Boolean);

    if ((host === "boards.greenhouse.io" || host === "job-boards.greenhouse.io") && segs[0]) {
      return {
        handled: true,
        items: await fetchGreenhouseBoard(segs[0], undefined, opportunityType, query),
      };
    }
    if (host === "jobs.lever.co" && segs[0]) {
      return {
        handled: true,
        items: await fetchLeverBoard(segs[0], undefined, opportunityType, query),
      };
    }
    if (host === "jobs.ashbyhq.com" && segs[0]) {
      return {
        handled: true,
        items: await fetchAshbyBoard(segs[0], undefined, opportunityType, query),
      };
    }
  } catch {
    // ignore URL parse error here
  }
  return { handled: false, items: [] };
}
