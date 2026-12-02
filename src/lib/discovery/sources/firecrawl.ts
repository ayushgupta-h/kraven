import { checkRobotsTxt, validatePublicUrl } from "@/lib/guards/robots-check";
import { waitForHostSlot } from "@/lib/security/rate-limiter";
import { matchesOpportunityType } from "../classifier";
import type { OpportunityType, RawDiscoveredInternship } from "../types";

function extractCompanyFromUrl(rawUrl: string, title: string): string {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.replace(/^www\./, "");
    if (host.includes("greenhouse.io") || host.includes("lever.co") || host.includes("ashbyhq.com")) {
      const seg = u.pathname.split("/").filter(Boolean)[0];
      if (seg) return seg[0].toUpperCase() + seg.slice(1);
    }
    const atMatch = title.match(/\bat\s+([A-Z][A-Za-z0-9&.\- ]{1,30})/i);
    if (atMatch) return atMatch[1].trim();
    const base = host.split(".")[0] || "Company";
    return base[0].toUpperCase() + base.slice(1);
  } catch {
    return "Company";
  }
}

export async function searchInternshipsViaFirecrawl(params: {
  apiKey: string;
  query: string;
  domains: string[];
  regions: string[];
  opportunityType?: OpportunityType;
}): Promise<{ items: RawDiscoveredInternship[]; errors: string[] }> {
  if (!params.apiKey) {
    return { items: [], errors: ["Firecrawl API key not configured"] };
  }

  const opportunityType: OpportunityType = params.opportunityType ?? "internship";
  const domainPart =
    params.domains.length > 0 ? params.domains.slice(0, 2).join(" OR ") : "software AI engineering";
  const regionPart =
    params.regions.length > 0 ? params.regions.slice(0, 2).join(" ") : "India USA Europe remote";
  const q =
    opportunityType === "job"
      ? `${params.query || ""} ${domainPart} full time job openings 2026 ${regionPart} apply`.trim()
      : `${params.query || ""} ${domainPart} internship 2026 ${regionPart} apply`.trim();

  await waitForHostSlot("api.firecrawl.dev", 400);
  const res = await fetch("https://api.firecrawl.dev/v2/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify({
      query: q,
      limit: 8,
      scrapeOptions: {
        formats: ["markdown"],
        onlyMainContent: true,
      },
    }),
    signal: AbortSignal.timeout(25000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    return { items: [], errors: [`Firecrawl search HTTP ${res.status}: ${errText.slice(0, 160)}`] };
  }

  const json = (await res.json()) as {
    data?:
      | Array<{ url?: string; title?: string; description?: string; markdown?: string }>
      | { web?: Array<{ url?: string; title?: string; description?: string; markdown?: string }> };
  };

  const rows = Array.isArray(json.data) ? json.data : json.data?.web ?? [];
  const items: RawDiscoveredInternship[] = [];

  for (const row of rows) {
    if (!row.url) continue;
    const urlCheck = validatePublicUrl(row.url);
    if (!urlCheck.ok) continue;

    const title = (row.title || (opportunityType === "job" ? "Tech Role" : "Tech Internship"))
      .split(/\s[|\-–]\s/)[0]
      .trim();
    const content = row.markdown || row.description || "";
    if (content.length < 40) continue;
    if (!matchesOpportunityType(opportunityType, title, content)) continue;

    items.push({
      title,
      company: extractCompanyFromUrl(row.url, row.title || ""),
      sourceName: `Firecrawl (${urlCheck.url.hostname})`,
      sourceType: "firecrawl",
      sourceUrl: row.url,
      applyUrl: row.url,
      location: "See posting",
      rawDescription: content,
      format: "text",
      opportunityType,
    });
  }

  return { items, errors: [] };
}

export async function crawlCareerUrlViaFirecrawl(params: {
  apiKey: string;
  careerUrl: string;
  opportunityType?: OpportunityType;
}): Promise<{ items: RawDiscoveredInternship[]; skippedReason?: string }> {
  const opportunityType: OpportunityType = params.opportunityType ?? "internship";
  const robots = await checkRobotsTxt(params.careerUrl);
  if (!robots.allowed) {
    return { items: [], skippedReason: `Skipped ${params.careerUrl}: ${robots.reason}` };
  }
  if (!params.apiKey) {
    return { items: [], skippedReason: "Firecrawl API key missing for custom URL crawl" };
  }

  await waitForHostSlot("api.firecrawl.dev", 400);
  const mapRes = await fetch("https://api.firecrawl.dev/v2/map", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify({
      url: params.careerUrl,
      search:
        opportunityType === "job"
          ? "software ai engineer developer jobs careers openings"
          : "intern internship student graduate",
      limit: 12,
    }),
    signal: AbortSignal.timeout(20000),
  });

  let candidateUrls: string[] = [];
  if (mapRes.ok) {
    const mapJson = (await mapRes.json()) as {
      links?: Array<string | { url?: string }>;
    };
    candidateUrls = (mapJson.links ?? [])
      .map((l) => (typeof l === "string" ? l : l.url || ""))
      .filter((u) => /intern|career|job|position|opening|graduate/i.test(u))
      .slice(0, 6);
  }
  if (candidateUrls.length === 0) {
    candidateUrls = [params.careerUrl];
  }

  const items: RawDiscoveredInternship[] = [];
  for (const targetUrl of candidateUrls) {
    const rCheck = await checkRobotsTxt(targetUrl);
    if (!rCheck.allowed) continue;

    await waitForHostSlot("api.firecrawl.dev", 350);
    const scrapeRes = await fetch("https://api.firecrawl.dev/v2/scrape", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify({
        url: targetUrl,
        formats: ["markdown"],
        onlyMainContent: true,
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!scrapeRes.ok) continue;

    const scrapeJson = (await scrapeRes.json()) as {
      data?: {
        markdown?: string;
        metadata?: { title?: string; sourceURL?: string };
      };
    };
    const md = scrapeJson.data?.markdown || "";
    const metaTitle =
      scrapeJson.data?.metadata?.title ||
      (opportunityType === "job" ? "Engineering Role" : "Internship Role");
    if (!md || !matchesOpportunityType(opportunityType, metaTitle, md)) continue;

    const sourceUrl = scrapeJson.data?.metadata?.sourceURL || targetUrl;
    items.push({
      title: metaTitle.split(/\s[|\-–]\s/)[0].trim(),
      company: extractCompanyFromUrl(sourceUrl, metaTitle),
      sourceName: `Firecrawl (${new URL(sourceUrl).hostname})`,
      sourceType: "firecrawl",
      sourceUrl,
      applyUrl: sourceUrl,
      location: "See posting",
      rawDescription: md,
      format: "text",
      opportunityType,
    });
  }

  return { items };
}
