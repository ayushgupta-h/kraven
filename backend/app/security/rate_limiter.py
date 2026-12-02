import asyncio
import time
from dataclasses import dataclass

_buckets: dict[str, list[float]] = {}
_last_host_call: dict[str, float] = {}
_host_locks: dict[str, asyncio.Lock] = {}


@dataclass
class RateLimitResult:
    allowed: bool
    remaining: int
    retry_after_ms: int


def check_rate_limit(key: str, max_requests: int, window_ms: int) -> RateLimitResult:
    """Sliding-window rate limiter keyed by user/IP/origin."""
    now_ms = time.time() * 1000.0
    cutoff = now_ms - window_ms
    timestamps = [t for t in _buckets.get(key, []) if t > cutoff]

    if len(timestamps) >= max_requests:
        oldest = timestamps[0] if timestamps else now_ms
        retry_after_ms = max(0, int(oldest + window_ms - now_ms))
        _buckets[key] = timestamps
        return RateLimitResult(allowed=False, remaining=0, retry_after_ms=retry_after_ms)

    timestamps.append(now_ms)
    _buckets[key] = timestamps
    return RateLimitResult(
        allowed=True,
        remaining=max(0, max_requests - len(timestamps)),
        retry_after_ms=0,
    )


async def wait_for_host_slot(host: str, min_interval_ms: int = 350) -> None:
    """Polite per-domain async throttle for external scraping/API calls."""
    lock = _host_locks.setdefault(host, asyncio.Lock())
    async with lock:
        now_ms = time.time() * 1000.0
        prev_ms = _last_host_call.get(host, 0.0)
        wait_ms = prev_ms + min_interval_ms - now_ms
        _last_host_call[host] = max(now_ms, prev_ms + min_interval_ms)
        if wait_ms > 0:
            await asyncio.sleep(wait_ms / 1000.0)
