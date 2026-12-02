from __future__ import annotations

import ipaddress
import re
import time
from dataclasses import dataclass
from urllib.parse import ParseResult, urlparse

import httpx

USER_AGENT = "InternOpsBot"
_CACHE_TTL_SEC = 30 * 60


@dataclass
class RobotsRule:
    allow: bool
    pattern: str


@dataclass
class RobotsGroup:
    agents: list[str]
    rules: list[RobotsRule]


@dataclass
class _RobotsCacheEntry:
    expires_at: float
    groups: list[RobotsGroup]
    unreachable: bool


_robots_cache: dict[str, _RobotsCacheEntry] = {}


def _is_private_ip(host: str) -> bool:
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return False
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_reserved
        or ip.is_multicast
        or ip.is_unspecified
    )


def validate_public_url(raw_url: str) -> tuple[bool, ParseResult | None, str]:
    try:
        parsed = urlparse((raw_url or "").strip())
    except Exception:
        return False, None, "Invalid URL syntax"

    if parsed.scheme not in ("http", "https"):
        return False, None, f"Blocked scheme: {parsed.scheme}:"

    host = (parsed.hostname or "").lower()
    if (
        not host
        or host == "localhost"
        or host.endswith(".localhost")
        or host.endswith(".local")
        or host.endswith(".internal")
    ):
        return False, None, f"Blocked private hostname: {host}"

    if _is_private_ip(host):
        return False, None, f"Blocked private IP address: {host}"

    return True, parsed, ""


def parse_robots_txt(raw_body: str) -> tuple[bool, list[RobotsGroup]]:
    body = raw_body.lstrip("\uFEFF")
    if re.search(r"<html|<!doctype\s+html|<head|<body", body[:512], re.IGNORECASE):
        return False, []
    trimmed_start = body.lstrip()
    if trimmed_start.startswith("{") or trimmed_start.startswith("["):
        return False, []

    groups: list[RobotsGroup] = []
    current_group: RobotsGroup | None = None
    seen_directive_in_group = False

    for raw_line in re.split(r"\r?\n", body):
        line = raw_line.split("#", 1)[0].strip()
        if not line or ":" not in line:
            continue
        field, value = line.split(":", 1)
        field = field.strip().lower()
        value = value.strip()
        if not field:
            continue

        if field == "user-agent":
            if current_group is None or seen_directive_in_group:
                current_group = RobotsGroup(agents=[], rules=[])
                groups.append(current_group)
                seen_directive_in_group = False
            if value:
                current_group.agents.append(value.lower())
        elif field in ("disallow", "allow") and current_group is not None:
            seen_directive_in_group = True
            current_group.rules.append(RobotsRule(allow=(field == "allow"), pattern=value))

    return True, groups


def _match_pattern_length(path_with_query: str, pattern: str) -> int:
    if not pattern:
        return -1
    end_anchored = pattern.endswith("$")
    core = pattern[:-1] if end_anchored else pattern
    escaped = ".*".join(re.escape(part) for part in core.split("*"))
    rx = re.compile(f"^{escaped}{'$' if end_anchored else ''}")
    return len(pattern) if rx.search(path_with_query) else -1


def is_path_allowed_by_groups(
    path_with_query: str,
    groups: list[RobotsGroup],
    agent_name: str = USER_AGENT,
) -> bool:
    target_agent = agent_name.lower()
    specific = [g for g in groups if any(a == target_agent for a in g.agents)]
    wildcard = [g for g in groups if "*" in g.agents]
    relevant = specific if specific else wildcard
    if not relevant:
        return True

    best_len = -1
    best_allow = True
    for group in relevant:
        for rule in group.rules:
            if not rule.allow and rule.pattern == "":
                continue
            length = _match_pattern_length(path_with_query, rule.pattern)
            if length > best_len:
                best_len = length
                best_allow = rule.allow
            elif length == best_len and length >= 0 and not rule.allow:
                best_allow = False
    return best_allow


async def check_robots_txt(raw_url: str) -> tuple[bool, str]:
    ok, parsed, reason = validate_public_url(raw_url)
    if not ok or parsed is None:
        return False, reason

    origin = f"{parsed.scheme}://{parsed.netloc}"
    path_with_query = f"{parsed.path or '/'}{('?' + parsed.query) if parsed.query else ''}"

    cached = _robots_cache.get(origin)
    now = time.time()
    if cached and cached.expires_at > now:
        if cached.unreachable:
            return False, "robots.txt unreachable or unreadable (fail-closed)"
        allowed = is_path_allowed_by_groups(path_with_query, cached.groups)
        return allowed, ("Permitted by robots.txt" if allowed else "Disallowed by site robots.txt policy")

    try:
        async with httpx.AsyncClient(timeout=7.0) as client:
            res = await client.get(f"{origin}/robots.txt", headers={"User-Agent": f"{USER_AGENT}/1.0"})

        if res.status_code in (404, 410):
            _robots_cache[origin] = _RobotsCacheEntry(expires_at=now + _CACHE_TTL_SEC, groups=[], unreachable=False)
            return True, "No robots.txt published (HTTP 404)"

        if res.status_code >= 400:
            _robots_cache[origin] = _RobotsCacheEntry(expires_at=now + 300, groups=[], unreachable=True)
            return False, f"robots.txt returned HTTP {res.status_code}"

        valid, groups = parse_robots_txt(res.text)
        if not valid:
            _robots_cache[origin] = _RobotsCacheEntry(expires_at=now + _CACHE_TTL_SEC, groups=[], unreachable=True)
            return False, "robots.txt returned non-policy HTML/JSON payload (fail-closed)"

        _robots_cache[origin] = _RobotsCacheEntry(expires_at=now + _CACHE_TTL_SEC, groups=groups, unreachable=False)
        allowed = is_path_allowed_by_groups(path_with_query, groups)
        return allowed, ("Permitted by robots.txt" if allowed else "Disallowed by site robots.txt policy")
    except Exception as exc:
        return False, f"Failed to verify robots.txt: {exc}"
