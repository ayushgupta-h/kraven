import net from "node:net";

const USER_AGENT = "InternOpsBot";

interface RobotsRule {
  allow: boolean;
  pattern: string;
}

interface RobotsGroup {
  agents: string[];
  rules: RobotsRule[];
}

const robotsCache = new Map<string, { expiresAt: number; groups: RobotsGroup[]; unreachable: boolean }>();
const CACHE_TTL_MS = 30 * 60 * 1000;

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map((n) => parseInt(n, 10));
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const norm = ip.toLowerCase();
    return (
      norm === "::1" ||
      norm.startsWith("fe80:") ||
      norm.startsWith("fc") ||
      norm.startsWith("fd")
    );
  }
  return false;
}

/**
 * SSRF protection: only allows public HTTP/HTTPS URLs.
 */
export function validatePublicUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; reason: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reason: "Invalid URL syntax" };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, reason: `Blocked scheme: ${parsed.protocol}` };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return { ok: false, reason: `Blocked private hostname: ${host}` };
  }

  if (net.isIP(host) && isPrivateIp(host)) {
    return { ok: false, reason: `Blocked private IP address: ${host}` };
  }

  return { ok: true, url: parsed };
}

/**
 * Strict RFC 9309 robots.txt parser ported from ai-job-search/tools/robots_check.py.
 * Handles UTF-8 BOM, blank lines inside records, longest-match precedence, and fails closed
 * when a 200 response returns HTML/JSON instead of a valid robots.txt.
 */
export function parseRobotsTxt(rawBody: string): { valid: boolean; groups: RobotsGroup[] } {
  const body = rawBody.replace(/^\uFEFF/, "");
  if (/<html|<!doctype\s+html|<head|<body/i.test(body.slice(0, 512))) {
    return { valid: false, groups: [] };
  }
  const trimmedStart = body.trimStart();
  if (trimmedStart.startsWith("{") || trimmedStart.startsWith("[")) {
    return { valid: false, groups: [] };
  }

  const groups: RobotsGroup[] = [];
  let currentGroup: RobotsGroup | null = null;
  let seenDirectiveInGroup = false;

  for (const rawLine of body.split(/\r?\n/)) {
    const commentIdx = rawLine.indexOf("#");
    const line = (commentIdx >= 0 ? rawLine.slice(0, commentIdx) : rawLine).trim();
    if (!line) {
      // RFC 9309: blank lines inside a record do not terminate it unless a rule already appeared;
      // keep accepting rules cleanly and start a new group only on the next User-agent.
      continue;
    }

    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (field === "user-agent") {
      if (!currentGroup || seenDirectiveInGroup) {
        currentGroup = { agents: [], rules: [] };
        groups.push(currentGroup);
        seenDirectiveInGroup = false;
      }
      if (value) currentGroup.agents.push(value.toLowerCase());
    } else if ((field === "disallow" || field === "allow") && currentGroup) {
      seenDirectiveInGroup = true;
      currentGroup.rules.push({
        allow: field === "allow",
        pattern: value,
      });
    }
  }

  return { valid: true, groups };
}

function matchPatternLength(pathWithQuery: string, pattern: string): number {
  if (!pattern) return -1;
  const endAnchored = pattern.endsWith("$");
  const core = endAnchored ? pattern.slice(0, -1) : pattern;
  const escaped = core
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  const regex = new RegExp(`^${escaped}${endAnchored ? "$" : ""}`);
  return regex.test(pathWithQuery) ? pattern.length : -1;
}

export function isPathAllowedByGroups(
  pathWithQuery: string,
  groups: RobotsGroup[],
  agentName = USER_AGENT
): boolean {
  const targetAgent = agentName.toLowerCase();
  const specific = groups.filter((g) => g.agents.some((a) => a === targetAgent));
  const wildcard = groups.filter((g) => g.agents.includes("*"));
  const relevant = specific.length > 0 ? specific : wildcard;

  if (relevant.length === 0) return true;

  let bestLen = -1;
  let bestAllow = true;

  for (const group of relevant) {
    for (const rule of group.rules) {
      if (!rule.allow && rule.pattern === "") continue; // Empty Disallow = allow all
      const len = matchPatternLength(pathWithQuery, rule.pattern);
      if (len > bestLen) {
        bestLen = len;
        bestAllow = rule.allow;
      } else if (len === bestLen && len >= 0 && !rule.allow) {
        // On equal specificity, Disallow wins (cautious policy)
        bestAllow = false;
      }
    }
  }

  return bestAllow;
}

export async function checkRobotsTxt(
  rawUrl: string
): Promise<{ allowed: boolean; reason: string }> {
  const urlCheck = validatePublicUrl(rawUrl);
  if (!urlCheck.ok) {
    return { allowed: false, reason: urlCheck.reason };
  }

  const parsed = urlCheck.url;
  const origin = parsed.origin;
  const pathWithQuery = `${parsed.pathname}${parsed.search}`;

  const cached = robotsCache.get(origin);
  if (cached && cached.expiresAt > Date.now()) {
    if (cached.unreachable) {
      return { allowed: false, reason: "robots.txt unreachable or unreadable (fail-closed)" };
    }
    const allowed = isPathAllowedByGroups(pathWithQuery, cached.groups);
    return {
      allowed,
      reason: allowed ? "Permitted by robots.txt" : "Disallowed by site robots.txt policy",
    };
  }

  try {
    const res = await fetch(`${origin}/robots.txt`, {
      headers: { "User-Agent": `${USER_AGENT}/1.0` },
      signal: AbortSignal.timeout(7000),
    });

    if (res.status === 404 || res.status === 410) {
      robotsCache.set(origin, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        groups: [],
        unreachable: false,
      });
      return { allowed: true, reason: "No robots.txt published (HTTP 404)" };
    }

    if (!res.ok) {
      robotsCache.set(origin, {
        expiresAt: Date.now() + 5 * 60 * 1000,
        groups: [],
        unreachable: true,
      });
      return { allowed: false, reason: `robots.txt returned HTTP ${res.status}` };
    }

    const body = await res.text();
    const { valid, groups } = parseRobotsTxt(body);
    if (!valid) {
      robotsCache.set(origin, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        groups: [],
        unreachable: true,
      });
      return {
        allowed: false,
        reason: "robots.txt returned non-policy HTML/JSON payload (fail-closed)",
      };
    }

    robotsCache.set(origin, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      groups,
      unreachable: false,
    });

    const allowed = isPathAllowedByGroups(pathWithQuery, groups);
    return {
      allowed,
      reason: allowed ? "Permitted by robots.txt" : "Disallowed by site robots.txt policy",
    };
  } catch (err) {
    return {
      allowed: false,
      reason: `Failed to verify robots.txt: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
