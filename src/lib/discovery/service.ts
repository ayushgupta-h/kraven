import crypto from "node:crypto";
import { getDbClient } from "@/lib/db";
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

export async function ingestRawInternships(
  userId: string,
  rawList: RawDiscoveredInternship[],
  defaultType: OpportunityType = "internship",
  accessToken?: string
): Promise<{
  totalFound: number;
  newAdded: number;
  duplicatesSkipped: number;
  expiredFlagged: number;
  newIds: string[];
}> {
  const db = await getDbClient(accessToken);
  const { data: existingRows } = await db
    .from("kraven_internships")
    .select("canonical_key, source_url")
    .eq("user_id", userId);

  const existingList = (existingRows || []) as Array<{
    canonical_key: string;
    source_url: string;
  }>;
  const seenKeys = new Set(existingList.map((r) => r.canonical_key));
  const seenUrls = new Set(existingList.map((r) => r.source_url.replace(/\/+$/, "")));

  let duplicatesSkipped = 0;
  let expiredFlagged = 0;
  const newIds: string[] = [];
  const rowsToInsert: Record<string, unknown>[] = [];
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
    rowsToInsert.push({
      id,
      user_id: userId,
      opportunity_type: classified.opportunityType,
      canonical_key: key,
      title: classified.title,
      company: classified.company,
      source_name: classified.sourceName,
      source_type: classified.sourceType,
      source_url: classified.sourceUrl,
      apply_url: classified.applyUrl,
      domain_tags_json: JSON.stringify(classified.domainTags),
      work_mode: classified.workMode,
      region: classified.region,
      location: classified.location,
      is_paid: classified.isPaid,
      stipend_min: classified.stipendMin,
      stipend_max: classified.stipendMax,
      stipend_currency: classified.stipendCurrency,
      stipend_text: classified.stipendText,
      duration: classified.duration,
      required_skills_json: JSON.stringify(classified.requiredSkills),
      experience_level: classified.experienceLevel,
      eligibility_notes: classified.eligibilityNotes,
      academic_requirement: classified.academicRequirement,
      deadline: classified.deadline,
      is_accepting_applications: classified.isAcceptingApplications ? 1 : 0,
      status: classified.status,
      guard_verdict: classified.guardVerdict,
      guard_flags_json: JSON.stringify(classified.guardFlags),
      cleaned_description: classified.cleanedDescription,
      contact_email: classified.contactEmail,
      discovered_at: now,
      updated_at: now,
    });

    if (classified.status === "expired") expiredFlagged += 1;
    newIds.push(id);
  }

  for (let i = 0; i < rowsToInsert.length; i += 100) {
    const chunk = rowsToInsert.slice(i, i + 100);
    const { error } = await db.from("kraven_internships").insert(chunk);
    if (error) {
      throw new Error(`Failed saving discovered listings: ${error.message}`);
    }
  }

  return {
    totalFound: rawList.length,
    newAdded: rowsToInsert.length,
    duplicatesSkipped,
    expiredFlagged,
    newIds,
  };
}

export async function executeDiscoveryPipeline(
  userId: string,
  req: DiscoveryRequest,
  onProgress?: (progress: number, message: string) => void | Promise<void>,
  accessToken?: string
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
  const db = await getDbClient(accessToken);

  await db.from("kraven_discovery_runs").insert({
    id: runId,
    user_id: userId,
    opportunity_type: opportunityType,
    query: req.query || "",
    domains_json: JSON.stringify(req.domains),
    regions_json: JSON.stringify(req.regions),
    sources_json: JSON.stringify(req.sources),
    custom_urls_json: JSON.stringify(req.customUrls),
    status: "running",
    started_at: startedAt,
  });

  const creds = await getEffectiveCredentials(userId, undefined, accessToken);
  const collected: RawDiscoveredInternship[] = [];
  const warnings: string[] = [];

  try {
    await onProgress?.(10, `Querying public ATS boards for ${noun} (Greenhouse / Lever / Ashby)...`);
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

    if (req.customUrls.length > 0) {
      await onProgress?.(45, `Inspecting ${req.customUrls.length} custom career portal URL(s)...`);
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

    if (req.sources.includes("firecrawl")) {
      await onProgress?.(68, `Searching global ${noun} portals via Firecrawl...`);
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

    await onProgress?.(85, "Running posting_guard sanitization & canonical deduplication...");
    const stats = await ingestRawInternships(userId, collected, opportunityType, accessToken);

    await db
      .from("kraven_discovery_runs")
      .update({
        total_found: stats.totalFound,
        new_added: stats.newAdded,
        duplicates_skipped: stats.duplicatesSkipped,
        expired_flagged: stats.expiredFlagged,
        status: "completed",
        error: warnings.join("; "),
        completed_at: new Date().toISOString(),
      })
      .eq("id", runId)
      .eq("user_id", userId);

    await onProgress?.(100, `Discovery complete: ${stats.newAdded} new, ${stats.duplicatesSkipped} deduped.`);

    return {
      runId,
      ...stats,
      warnings,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await db
      .from("kraven_discovery_runs")
      .update({
        status: "failed",
        error: msg,
        completed_at: new Date().toISOString(),
      })
      .eq("id", runId)
      .eq("user_id", userId);
    logEvent("error", "discovery_run_failed", { userId, runId, error: msg });
    throw err;
  }
}

const UNREACHABLE_MAX_ATTEMPTS = 3;
const UNREACHABLE_MIN_SPAN_MS = 48 * 60 * 60 * 1000;

export async function runExpirySweep(
  userId: string,
  checkLiveUrls = false,
  accessToken?: string
): Promise<{ checked: number; expiredByDeadline: number; expiredByUrl: number; unreachable: number }> {
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();
  const db = await getDbClient(accessToken);

  const { data: rawRows } = await db
    .from("kraven_internships")
    .select("*")
    .eq("user_id", userId)
    .in("status", ["active", "unreachable"]);

  const rows = (rawRows || []) as InternshipRow[];
  let expiredByDeadline = 0;
  let expiredByUrl = 0;
  let unreachable = 0;

  for (const row of rows) {
    if (row.deadline && /^\d{4}-\d{2}-\d{2}$/.test(row.deadline) && row.deadline < today) {
      await db
        .from("kraven_internships")
        .update({
          status: "expired",
          is_accepting_applications: 0,
          last_checked_at: now,
          updated_at: now,
        })
        .eq("id", row.id)
        .eq("user_id", userId);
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
        await db
          .from("kraven_internships")
          .update({
            status: "expired",
            is_accepting_applications: 0,
            last_checked_at: now,
            updated_at: now,
          })
          .eq("id", row.id)
          .eq("user_id", userId);
        expiredByUrl += 1;
      } else if (res.ok) {
        await db
          .from("kraven_internships")
          .update({
            status: "active",
            unreachable_attempts: 0,
            first_unreachable_at: null,
            last_checked_at: now,
            updated_at: now,
          })
          .eq("id", row.id)
          .eq("user_id", userId);
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } catch {
      const attempts = row.unreachable_attempts + 1;
      const firstAt = row.first_unreachable_at || now;
      const elapsed = Date.now() - new Date(firstAt).getTime();
      if (attempts >= UNREACHABLE_MAX_ATTEMPTS && elapsed >= UNREACHABLE_MIN_SPAN_MS) {
        await db
          .from("kraven_internships")
          .update({
            status: "expired",
            is_accepting_applications: 0,
            unreachable_attempts: attempts,
            first_unreachable_at: firstAt,
            last_checked_at: now,
            updated_at: now,
          })
          .eq("id", row.id)
          .eq("user_id", userId);
        expiredByUrl += 1;
      } else {
        await db
          .from("kraven_internships")
          .update({
            status: "unreachable",
            unreachable_attempts: attempts,
            first_unreachable_at: firstAt,
            last_checked_at: now,
            updated_at: now,
          })
          .eq("id", row.id)
          .eq("user_id", userId);
        unreachable += 1;
      }
    }
  }

  return { checked: rows.length, expiredByDeadline, expiredByUrl, unreachable };
}

export async function reclassifyStoredInternships(
  userId: string,
  accessToken?: string
): Promise<number> {
  const db = await getDbClient(accessToken);
  const { data: rawRows } = await db
    .from("kraven_internships")
    .select("*")
    .eq("user_id", userId);

  const rows = (rawRows || []) as InternshipRow[];
  let updated = 0;
  const now = new Date().toISOString();
  for (const r of rows) {
    const nextRegion = classifyRegion(r.location, r.cleaned_description, r.title);
    const nextDomains = JSON.stringify(classifyDomains(r.title, r.cleaned_description));
    if (nextRegion !== r.region || nextDomains !== r.domain_tags_json) {
      await db
        .from("kraven_internships")
        .update({
          region: nextRegion,
          domain_tags_json: nextDomains,
          updated_at: now,
        })
        .eq("id", r.id)
        .eq("user_id", userId);
      updated += 1;
    }
  }
  return updated;
}
