import crypto from "node:crypto";
import { dbAll, dbGet, dbRun } from "@/lib/db";
import { getEffectiveCredentials } from "@/lib/ai/orchestrator";
import { makeCanonicalJobKey } from "@/lib/guards/job-key";
import { validatePublicUrl } from "@/lib/guards/robots-check";
import { logEvent } from "@/lib/security/logger";
import {
  classifyDomains,
  classifyRawInternship,
  classifyRegion,
} from "./classifier";
import {
  DEFAULT_ASHBY_BOARDS,
  DEFAULT_GREENHOUSE_BOARDS,
  DEFAULT_LEVER_BOARDS,
  fetchAshbyBoard,
  fetchGreenhouseBoard,
  fetchLeverBoard,
  tryFetchCustomAtsUrl,
} from "./sources/ats-boards";
import {
  crawlCareerUrlViaFirecrawl,
  searchInternshipsViaFirecrawl,
} from "./sources/firecrawl";
import {
  fetchArbeitnowInternships,
  fetchRemotiveInternships,
} from "./sources/open-boards";
import type {
  DiscoveryRequest,
  InternshipStatus,
  NormalizedInternship,
  OpportunityType,
  RawDiscoveredInternship,
} from "./types";

interface InternshipRow {
  id: string;
  user_id: string;
  opportunity_type?: string;
  canonical_key: string;
  title: string;
  company: string;
  source_name: string;
  source_type: string;
  source_url: string;
  apply_url: string;
  domain_tags_json: string;
  work_mode: string;
  region: string;
  location: string;
  is_paid: string;
  stipend_min: number | null;
  stipend_max: number | null;
  stipend_currency: string;
  stipend_text: string;
  duration: string;
  required_skills_json: string;
  experience_level: string;
  eligibility_notes: string;
  academic_requirement: string;
  deadline: string | null;
  is_accepting_applications: number;
  status: string;
  unreachable_attempts: number;
  first_unreachable_at: string | null;
  last_checked_at: string | null;
  guard_verdict: string;
  guard_flags_json: string;
  cleaned_description: string;
  contact_email: string;
  discovered_at: string;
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

export function mapInternshipRow(row: InternshipRow): NormalizedInternship {
  return {
    id: row.id,
    userId: row.user_id,
    opportunityType: row.opportunity_type === "job" ? "job" : "internship",
    canonicalKey: row.canonical_key,
    title: row.title,
    company: row.company,
    sourceName: row.source_name,
    sourceType: row.source_type,
    sourceUrl: row.source_url,
    applyUrl: row.apply_url,
    domainTags: Array.from(new Set(safeJson<string[]>(row.domain_tags_json, []))),
    workMode: row.work_mode as NormalizedInternship["workMode"],
    region: row.region as NormalizedInternship["region"],
    location: row.location,
    isPaid: row.is_paid as NormalizedInternship["isPaid"],
    stipendMin: row.stipend_min,
    stipendMax: row.stipend_max,
    stipendCurrency: row.stipend_currency || "",
    stipendText: row.stipend_text || "Not specified",
    duration: row.duration || "Not specified",
    requiredSkills: Array.from(new Set(safeJson<string[]>(row.required_skills_json, []))),
    experienceLevel: row.experience_level || "Student / Fresher",
    eligibilityNotes: row.eligibility_notes || "",
    academicRequirement: row.academic_requirement || "",
    deadline: row.deadline,
    isAcceptingApplications: row.is_accepting_applications === 1,
    status: row.status as InternshipStatus,
    unreachableAttempts: row.unreachable_attempts,
    firstUnreachableAt: row.first_unreachable_at,
    lastCheckedAt: row.last_checked_at,
    guardVerdict: row.guard_verdict as NormalizedInternship["guardVerdict"],
    guardFlags: safeJson(row.guard_flags_json, []),
    cleanedDescription: row.cleaned_description,
    contactEmail: row.contact_email || "",
    discoveredAt: row.discovered_at,
    updatedAt: row.updated_at,
  };
}

export function ingestRawInternships(
  userId: string,
  rawList: RawDiscoveredInternship[],
  defaultType: OpportunityType = "internship"
): {
  totalFound: number;
  newAdded: number;
  duplicatesSkipped: number;
  expiredFlagged: number;
  newIds: string[];
} {
  const existingRows = dbAll<{ canonical_key: string; source_url: string }>(
    `SELECT canonical_key, source_url FROM internships WHERE user_id = ?`,
    userId
  );
  const seenKeys = new Set(existingRows.map((r) => r.canonical_key));
  const seenUrls = new Set(existingRows.map((r) => r.source_url.replace(/\/+$/, "")));

  let newAdded = 0;
  let duplicatesSkipped = 0;
  let expiredFlagged = 0;
  const newIds: string[] = [];
  const now = new Date().toISOString();

  for (const raw of rawList) {
    if (!raw.title || !raw.sourceUrl) continue;
    const normUrl = raw.sourceUrl.replace(/\/+$/, "");
    const key = makeCanonicalJobKey(raw.company, raw.title, normUrl);

    if (seenKeys.has(key) || seenUrls.has(normUrl)) {
      duplicatesSkipped += 1;
      continue;
    }

    const classified = classifyRawInternship(raw, defaultType);
    if (classified.guardVerdict === "refused") {
      continue;
    }

    seenKeys.add(key);
    seenUrls.add(normUrl);

    const id = crypto.randomUUID();
    dbRun(
      `INSERT INTO internships (
        id, user_id, opportunity_type, canonical_key, title, company, source_name, source_type,
        source_url, apply_url, domain_tags_json, work_mode, region, location,
        is_paid, stipend_min, stipend_max, stipend_currency, stipend_text,
        duration, required_skills_json, experience_level, eligibility_notes,
        academic_requirement, deadline, is_accepting_applications, status,
        guard_verdict, guard_flags_json, cleaned_description, contact_email,
        discovered_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      userId,
      classified.opportunityType,
      key,
      classified.title,
      classified.company,
      classified.sourceName,
      classified.sourceType,
      classified.sourceUrl,
      classified.applyUrl,
      JSON.stringify(classified.domainTags),
      classified.workMode,
      classified.region,
      classified.location,
      classified.isPaid,
      classified.stipendMin,
      classified.stipendMax,
      classified.stipendCurrency,
      classified.stipendText,
      classified.duration,
      JSON.stringify(classified.requiredSkills),
      classified.experienceLevel,
      classified.eligibilityNotes,
      classified.academicRequirement,
      classified.deadline,
      classified.isAcceptingApplications ? 1 : 0,
      classified.status,
      classified.guardVerdict,
      JSON.stringify(classified.guardFlags),
      classified.cleanedDescription,
      classified.contactEmail,
      now,
      now
    );

    newAdded += 1;
    if (classified.status === "expired") expiredFlagged += 1;
    newIds.push(id);
  }

  return {
    totalFound: rawList.length,
    newAdded,
    duplicatesSkipped,
    expiredFlagged,
    newIds,
  };
}

export async function executeDiscoveryPipeline(
  userId: string,
  req: DiscoveryRequest,
  onProgress?: (progress: number, message: string) => void
): Promise<{
  runId: string;
  totalFound: number;
  newAdded: number;
  duplicatesSkipped: number;
  expiredFlagged: number;
  newIds: string[];
  warnings: string[];
}> {
  const opportunityType: OpportunityType = req.opportunityType ?? "internship";
  const noun = opportunityType === "job" ? "jobs" : "internships";
  const runId = crypto.randomUUID();
  const startedAt = new Date().toISOString();
  dbRun(
    `INSERT INTO discovery_runs (
      id, user_id, opportunity_type, query, domains_json, regions_json, sources_json, custom_urls_json, status, started_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'running', ?)`,
    runId,
    userId,
    opportunityType,
    req.query || "",
    JSON.stringify(req.domains),
    JSON.stringify(req.regions),
    JSON.stringify(req.sources),
    JSON.stringify(req.customUrls),
    startedAt
  );

  const creds = getEffectiveCredentials(userId);
  const collected: RawDiscoveredInternship[] = [];
  const warnings: string[] = [];

  try {
    onProgress?.(10, `Querying public ATS boards for ${noun} (Greenhouse / Lever / Ashby)...`);
    const atsPromises: Array<Promise<RawDiscoveredInternship[]>> = [];

    if (req.sources.includes("greenhouse")) {
      for (const b of DEFAULT_GREENHOUSE_BOARDS) {
        atsPromises.push(
          fetchGreenhouseBoard(b.token, b.name, opportunityType, req.query).catch(() => [])
        );
      }
    }
    if (req.sources.includes("lever")) {
      for (const b of DEFAULT_LEVER_BOARDS) {
        atsPromises.push(
          fetchLeverBoard(b.token, b.name, opportunityType, req.query).catch(() => [])
        );
      }
    }
    if (req.sources.includes("ashby")) {
      for (const b of DEFAULT_ASHBY_BOARDS) {
        atsPromises.push(
          fetchAshbyBoard(b.token, b.name, opportunityType, req.query).catch(() => [])
        );
      }
    }
    if (req.sources.includes("remotive")) {
      atsPromises.push(fetchRemotiveInternships(req.query, opportunityType).catch(() => []));
    }
    if (req.sources.includes("arbeitnow")) {
      atsPromises.push(fetchArbeitnowInternships(opportunityType).catch(() => []));
    }

    const atsResults = await Promise.all(atsPromises);
    for (const batch of atsResults) {
      collected.push(...batch);
    }

    // Custom URLs (either direct ATS APIs or Firecrawl robots-checked map+scrape)
    if (req.customUrls.length > 0) {
      onProgress?.(45, `Inspecting ${req.customUrls.length} custom career portal URL(s)...`);
      for (const rawUrl of req.customUrls.slice(0, 6)) {
        const valid = validatePublicUrl(rawUrl);
        if (!valid.ok) {
          warnings.push(`Blocked URL ${rawUrl}: ${valid.reason}`);
          continue;
        }
        const ats = await tryFetchCustomAtsUrl(rawUrl, opportunityType, req.query).catch(() => ({
          handled: false,
          items: [],
        }));
        if (ats.handled) {
          collected.push(...ats.items);
        } else {
          const fc = await crawlCareerUrlViaFirecrawl({
            apiKey: creds.firecrawlKey,
            careerUrl: rawUrl,
            opportunityType,
          });
          if (fc.skippedReason) warnings.push(fc.skippedReason);
          collected.push(...fc.items);
        }
      }
    }

    // Firecrawl global search
    if (req.sources.includes("firecrawl")) {
      onProgress?.(68, `Searching global ${noun} portals via Firecrawl...`);
      const fcSearch = await searchInternshipsViaFirecrawl({
        apiKey: creds.firecrawlKey,
        query: req.query,
        domains: req.domains,
        regions: req.regions,
        opportunityType,
      });
      warnings.push(...fcSearch.errors);
      collected.push(...fcSearch.items);
    }

    // Filter to requested domains/regions if specified strictly by user query,
    // while keeping broad discoveries if no restrictive query was typed.
    onProgress?.(85, "Running posting_guard sanitization & canonical deduplication...");
    const stats = ingestRawInternships(userId, collected, opportunityType);

    dbRun(
      `UPDATE discovery_runs SET
        total_found = ?, new_added = ?, duplicates_skipped = ?, expired_flagged = ?,
        status = 'completed', error = ?, completed_at = ?
       WHERE id = ?`,
      stats.totalFound,
      stats.newAdded,
      stats.duplicatesSkipped,
      stats.expiredFlagged,
      warnings.join("; "),
      new Date().toISOString(),
      runId
    );

    onProgress?.(100, `Discovery complete: ${stats.newAdded} new, ${stats.duplicatesSkipped} deduped.`);

    return {
      runId,
      ...stats,
      warnings,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    dbRun(
      `UPDATE discovery_runs SET status = 'failed', error = ?, completed_at = ? WHERE id = ?`,
      msg,
      new Date().toISOString(),
      runId
    );
    logEvent("error", "discovery_run_failed", { userId, runId, error: msg });
    throw err;
  }
}

const UNREACHABLE_MAX_ATTEMPTS = 3;
const UNREACHABLE_MIN_SPAN_MS = 48 * 60 * 60 * 1000;

/**
 * Expiry sweep ported from ai-job-search/tools/rank_state.py:
 * 1. Marks active internships whose explicit deadline < today as `expired`.
 * 2. Optionally checks live URLs (retiring `unreachable` -> `expired` after 3 attempts >= 48h apart,
 *    or immediately on HTTP 404/410).
 */
export async function runExpirySweep(
  userId: string,
  checkLiveUrls = false
): Promise<{ checked: number; expiredByDeadline: number; expiredByUrl: number; unreachable: number }> {
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();

  const rows = dbAll<InternshipRow>(
    `SELECT * FROM internships WHERE user_id = ? AND status IN ('active', 'unreachable')`,
    userId
  );

  let expiredByDeadline = 0;
  let expiredByUrl = 0;
  let unreachable = 0;

  for (const row of rows) {
    if (row.deadline && /^\d{4}-\d{2}-\d{2}$/.test(row.deadline) && row.deadline < today) {
      dbRun(
        `UPDATE internships SET status = 'expired', is_accepting_applications = 0, last_checked_at = ?, updated_at = ? WHERE id = ?`,
        now,
        now,
        row.id
      );
      expiredByDeadline += 1;
      continue;
    }

    if (!checkLiveUrls) continue;
    const valid = validatePublicUrl(row.source_url);
    if (!valid.ok) continue;

    try {
      const res = await fetch(row.source_url, {
        method: "HEAD",
        signal: AbortSignal.timeout(6000),
      });
      if (res.status === 404 || res.status === 410) {
        dbRun(
          `UPDATE internships SET status = 'expired', is_accepting_applications = 0, last_checked_at = ?, updated_at = ? WHERE id = ?`,
          now,
          now,
          row.id
        );
        expiredByUrl += 1;
      } else if (res.ok) {
        dbRun(
          `UPDATE internships SET status = 'active', unreachable_attempts = 0, first_unreachable_at = NULL, last_checked_at = ?, updated_at = ? WHERE id = ?`,
          now,
          now,
          row.id
        );
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } catch {
      const attempts = row.unreachable_attempts + 1;
      const firstAt = row.first_unreachable_at || now;
      const elapsed = Date.now() - new Date(firstAt).getTime();
      if (attempts >= UNREACHABLE_MAX_ATTEMPTS && elapsed >= UNREACHABLE_MIN_SPAN_MS) {
        dbRun(
          `UPDATE internships SET status = 'expired', is_accepting_applications = 0, unreachable_attempts = ?, first_unreachable_at = ?, last_checked_at = ?, updated_at = ? WHERE id = ?`,
          attempts,
          firstAt,
          now,
          now,
          row.id
        );
        expiredByUrl += 1;
      } else {
        dbRun(
          `UPDATE internships SET status = 'unreachable', unreachable_attempts = ?, first_unreachable_at = ?, last_checked_at = ?, updated_at = ? WHERE id = ?`,
          attempts,
          firstAt,
          now,
          now,
          row.id
        );
        unreachable += 1;
      }
    }
  }

  return { checked: rows.length, expiredByDeadline, expiredByUrl, unreachable };
}

export function reclassifyStoredInternships(userId?: string): number {
  const rows = userId
    ? dbAll<InternshipRow>(`SELECT * FROM internships WHERE user_id = ?`, userId)
    : dbAll<InternshipRow>(`SELECT * FROM internships`);

  let updated = 0;
  const now = new Date().toISOString();
  for (const r of rows) {
    const nextRegion = classifyRegion(r.location, r.cleaned_description, r.title);
    const nextDomains = JSON.stringify(classifyDomains(r.title, r.cleaned_description));
    if (nextRegion !== r.region || nextDomains !== r.domain_tags_json) {
      dbRun(
        `UPDATE internships SET region = ?, domain_tags_json = ?, updated_at = ? WHERE id = ?`,
        nextRegion,
        nextDomains,
        now,
        r.id
      );
      updated += 1;
    }
  }
  return updated;
}
