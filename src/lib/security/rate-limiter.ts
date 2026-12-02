interface Bucket {
  timestamps: number[];
}

const globalForRateLimit = globalThis as unknown as {
  __internopsRateBuckets?: Map<string, Bucket>;
};

const buckets =
  globalForRateLimit.__internopsRateBuckets ?? new Map<string, Bucket>();
globalForRateLimit.__internopsRateBuckets = buckets;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

/**
 * Sliding-window rate limiter keyed by user/IP/origin.
 */
export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const cutoff = now - windowMs;
  const bucket = buckets.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

  if (bucket.timestamps.length >= maxRequests) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterMs = Math.max(0, oldest + windowMs - now);
    buckets.set(key, bucket);
    return { allowed: false, remaining: 0, retryAfterMs };
  }

  bucket.timestamps.push(now);
  buckets.set(key, bucket);
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - bucket.timestamps.length),
    retryAfterMs: 0,
  };
}

/**
 * Polite per-domain throttle for external scraping/API requests.
 */
const lastHostCall = new Map<string, number>();

export async function waitForHostSlot(host: string, minIntervalMs = 350): Promise<void> {
  const now = Date.now();
  const prev = lastHostCall.get(host) ?? 0;
  const wait = prev + minIntervalMs - now;
  lastHostCall.set(host, Math.max(now, prev + minIntervalMs));
  if (wait > 0) {
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
}
